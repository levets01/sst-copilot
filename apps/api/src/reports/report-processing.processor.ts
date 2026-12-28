import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { ReportProcessingStatus, SafetyRiskLevel } from '@prisma/client';
import { Job } from 'bullmq';
import * as crypto from 'crypto';
import { AiService } from '../ai/ai.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { StorageService } from '../common/storage/storage.service';
import { PdfService } from '../pdf/pdf.service';
import {
  SAFETY_REPORTS_QUEUE,
  WhatsappService,
} from '../whatsapp/whatsapp.service';
import { SafetyReportJobPayload } from '../whatsapp/whatsapp.types';

const RISK_LABELS_ES: Record<SafetyRiskLevel, string> = {
  LOW: 'Bajo',
  MEDIUM: 'Medio',
  HIGH: 'Alto',
  CRITICAL: 'Crítico',
};

@Processor(SAFETY_REPORTS_QUEUE)
export class ReportProcessingProcessor extends WorkerHost {
  private readonly logger = new Logger(ReportProcessingProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly aiService: AiService,
    private readonly pdfService: PdfService,
    private readonly storageService: StorageService,
    private readonly whatsappService: WhatsappService,
  ) {
    super();
  }

  async process(job: Job<SafetyReportJobPayload>): Promise<void> {
    const data = job.data;
    this.logger.log(`Procesando reporte ${data.reportId} (intento ${job.attemptsMade + 1})`);

    await this.prisma.safetyReport.update({
      where: { id: data.reportId },
      data: {
        processingStatus: ReportProcessingStatus.PROCESSING,
        processingError: null,
      },
    });

    const report = await this.prisma.safetyReport.findUniqueOrThrow({
      where: { id: data.reportId },
      include: {
        organization: true,
        worker: true,
      },
    });

    let mediaBuffer: Buffer | null = null;
    let mediaMimeType = data.mediaMimeType ?? report.mediaMimeType ?? undefined;
    let mediaKey = data.localMediaKey ?? report.mediaKey ?? undefined;

    if (data.whatsappMediaId && !mediaKey) {
      const downloaded = await this.whatsappService.downloadMedia(
        data.whatsappMediaId,
      );
      mediaBuffer = downloaded.buffer;
      mediaMimeType = downloaded.mimeType;

      const ext = this.extensionFromMime(mediaMimeType);
      mediaKey = `reports/${data.organizationId}/${data.reportId}/evidence.${ext}`;
      await this.storageService.saveBuffer(
        mediaKey,
        mediaBuffer,
        mediaMimeType,
      );
    } else if (mediaKey && !mediaBuffer) {
      mediaBuffer = await this.storageService.getBuffer(mediaKey);
    }

    let audioTranscript: string | undefined;
    let imageAnalysis: string | undefined;
    let imageBufferForPdf: Buffer | null = null;

    if (mediaBuffer && mediaMimeType?.startsWith('audio/')) {
      audioTranscript = await this.aiService.transcribeAudio(
        mediaBuffer,
        mediaMimeType,
      );
    } else if (mediaBuffer && mediaMimeType?.startsWith('image/')) {
      imageBufferForPdf = mediaBuffer;
      imageAnalysis = await this.aiService.analyzeSafetyImage(
        mediaBuffer,
        mediaMimeType,
        data.rawText,
      );
    }

    const extracted = await this.aiService.extractStructuredReport({
      rawText: data.rawText,
      audioTranscript,
      imageAnalysis,
      organizationName: report.organization.name,
      economicActivity: report.organization.economicActivity,
      workerName: report.worker.fullName,
      workerJobTitle: report.worker.jobTitle,
      workerArea: report.worker.area,
    });

    const hashInput = JSON.stringify({
      reportId: report.id,
      reportCode: report.reportCode,
      organizationId: report.organizationId,
      workerId: report.workerId,
      reportedAt: report.reportedAt.toISOString(),
      rawText: data.rawText ?? null,
      audioTranscript: audioTranscript ?? null,
      mediaSha256: mediaBuffer
        ? crypto.createHash('sha256').update(mediaBuffer).digest('hex')
        : null,
    });
    const evidenceHash = crypto
      .createHash('sha256')
      .update(hashInput)
      .digest('hex');

    const otpCode = this.whatsappService.generateOtpCode();

    const updatedForPdf = await this.prisma.safetyReport.update({
      where: { id: report.id },
      data: {
        reportType: extracted.reportType,
        title: extracted.title,
        formalDescription: extracted.formalDescription,
        location: extracted.location,
        riskLevel: extracted.riskLevel,
        hazardCategory: extracted.hazardCategory,
        recommendedAction: extracted.recommendedAction,
        aiConfidence: extracted.aiConfidence,
        audioTranscript,
        imageAnalysis,
        mediaKey,
        mediaMimeType,
        evidenceHash,
        otpCode,
      },
    });

    const pdfBuffer = await this.pdfService.generateSafetyReportPdf({
      report: updatedForPdf,
      organization: report.organization,
      worker: report.worker,
      imageBuffer: imageBufferForPdf,
    });

    const pdfKey = `reports/${data.organizationId}/${data.reportId}/${report.reportCode}.pdf`;
    await this.storageService.saveBuffer(pdfKey, pdfBuffer, 'application/pdf');

    await this.prisma.safetyReport.update({
      where: { id: report.id },
      data: {
        pdfKey,
        processingStatus: ReportProcessingStatus.COMPLETED,
        processingError: null,
      },
    });

    if (data.sendWhatsAppReply) {
      const msg = [
        `✅ *Reporte SG-SST radicado: ${report.reportCode}*`,
        `Empresa: ${report.organization.name}`,
        `Hallazgo: ${extracted.title}`,
        `Nivel de riesgo: ${RISK_LABELS_ES[extracted.riskLevel]}`,
        `Ubicación: ${extracted.location}`,
        `Código OTP para firma digital: *${otpCode}*`,
        '',
        'Responde con este código de 6 dígitos para firmar digitalmente tu acta, o descárgala en el panel SST.',
      ].join('\n');
      await this.whatsappService.sendTextMessage(data.workerPhone, msg);
    }
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<SafetyReportJobPayload>, error: Error): Promise<void> {
    this.logger.error(
      `Falló procesamiento de reporte ${job.data.reportId}: ${error.message}`,
    );
    const maxAttempts = job.opts.attempts ?? 1;
    if (job.attemptsMade >= maxAttempts) {
      await this.prisma.safetyReport.update({
        where: { id: job.data.reportId },
        data: {
          processingStatus: ReportProcessingStatus.FAILED,
          processingError: error.message.slice(0, 500),
        },
      });
    }
  }

  private extensionFromMime(mimeType: string): string {
    const clean = mimeType.split(';')[0].trim().toLowerCase();
    const map: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'audio/ogg': 'ogg',
      'audio/opus': 'ogg',
      'audio/mpeg': 'mp3',
      'audio/mp4': 'm4a',
      'audio/wav': 'wav',
      'audio/webm': 'webm',
    };
    return map[clean] ?? 'bin';
  }
}
