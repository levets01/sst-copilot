import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  EppComplianceStatus,
  Organization,
  OtpSignatureStatus,
  ReportManagementStatus,
  ReportProcessingStatus,
  ReportSourceChannel,
  SafetyReport,
  SafetyReportType,
  SafetyRiskLevel,
  Worker,
} from '@prisma/client';
import { Queue } from 'bullmq';
import * as crypto from 'crypto';
import JSZip from 'jszip';
import { PrismaService } from '../common/prisma/prisma.service';
import { StorageService } from '../common/storage/storage.service';
import { PdfService } from '../pdf/pdf.service';
import { SAFETY_REPORTS_QUEUE } from '../whatsapp/whatsapp.service';
import { SafetyReportJobPayload } from '../whatsapp/whatsapp.types';
import { SimulateReportDto } from './dto/simulate-report.dto';
import { UpdateReportDto } from './dto/update-report.dto';

export interface ListReportsQuery {
  managementStatus?: ReportManagementStatus;
  riskLevel?: SafetyRiskLevel;
  reportType?: SafetyReportType;
  search?: string;
}

type ReportWithRelations = SafetyReport & {
  organization: Organization;
  worker: Worker;
};

const MANAGEMENT_STATUSES = new Set<string>(
  Object.values(ReportManagementStatus),
);
const RISK_LEVELS = new Set<string>(Object.values(SafetyRiskLevel));
const REPORT_TYPES = new Set<string>([
  ...Object.values(SafetyReportType),
  'EPP_DELIVERY',
]);
const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: StorageService,
    private readonly pdfService: PdfService,
    @InjectQueue(SAFETY_REPORTS_QUEUE)
    private readonly reportsQueue: Queue<SafetyReportJobPayload>,
  ) {}

  async list(organizationId: string, query: ListReportsQuery) {
    if (
      query.managementStatus &&
      !MANAGEMENT_STATUSES.has(String(query.managementStatus))
    ) {
      throw new BadRequestException('Estado de gestión inválido');
    }
    if (query.riskLevel && !RISK_LEVELS.has(String(query.riskLevel))) {
      throw new BadRequestException('Nivel de riesgo inválido');
    }
    if (query.reportType && !REPORT_TYPES.has(String(query.reportType))) {
      throw new BadRequestException('Tipo de reporte inválido');
    }

    const trimmedSearch = query.search?.trim();
    return this.prisma.safetyReport.findMany({
      where: {
        organizationId,
        ...(query.managementStatus
          ? { managementStatus: query.managementStatus }
          : {}),
        ...(query.riskLevel ? { riskLevel: query.riskLevel } : {}),
        ...(query.reportType ? { reportType: query.reportType } : {}),
        ...(trimmedSearch
          ? {
              OR: [
                { reportCode: { contains: trimmedSearch, mode: 'insensitive' } },
                { title: { contains: trimmedSearch, mode: 'insensitive' } },
                {
                  formalDescription: {
                    contains: trimmedSearch,
                    mode: 'insensitive',
                  },
                },
                { location: { contains: trimmedSearch, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        worker: {
          select: {
            id: true,
            fullName: true,
            documentNumber: true,
            jobTitle: true,
            area: true,
            phoneNumber: true,
          },
        },
      },
      orderBy: { reportedAt: 'desc' },
    });
  }

  async getStats(organizationId: string) {
    const [total, open, inProgress, closed, highOrCriticalOpen] =
      await Promise.all([
        this.prisma.safetyReport.count({ where: { organizationId } }),
        this.prisma.safetyReport.count({
          where: {
            organizationId,
            managementStatus: ReportManagementStatus.OPEN,
          },
        }),
        this.prisma.safetyReport.count({
          where: {
            organizationId,
            managementStatus: ReportManagementStatus.IN_PROGRESS,
          },
        }),
        this.prisma.safetyReport.count({
          where: {
            organizationId,
            managementStatus: ReportManagementStatus.CLOSED,
          },
        }),
        this.prisma.safetyReport.count({
          where: {
            organizationId,
            managementStatus: { not: ReportManagementStatus.CLOSED },
            riskLevel: { in: [SafetyRiskLevel.HIGH, SafetyRiskLevel.CRITICAL] },
          },
        }),
      ]);

    return {
      total,
      open,
      inProgress,
      closed,
      highOrCriticalOpen,
    };
  }

  async findOne(organizationId: string, reportId: string) {
    const report = await this.prisma.safetyReport.findFirst({
      where: { id: reportId, organizationId },
      include: {
        organization: true,
        worker: true,
      },
    });
    if (!report) {
      throw new NotFoundException('Reporte SG-SST no encontrado en esta empresa');
    }
    return report;
  }

  async update(
    organizationId: string,
    reportId: string,
    dto: UpdateReportDto,
  ) {
    const existing = await this.findOne(organizationId, reportId);

    const nextStatus = dto.managementStatus ?? existing.managementStatus;
    const closedAt =
      nextStatus === ReportManagementStatus.CLOSED
        ? existing.closedAt ?? new Date()
        : null;

    const updated = await this.prisma.safetyReport.update({
      where: { id: existing.id },
      data: {
        ...(dto.managementStatus !== undefined
          ? { managementStatus: dto.managementStatus }
          : {}),
        ...(dto.closureNotes !== undefined
          ? { closureNotes: dto.closureNotes.trim() }
          : {}),
        closedAt,
      },
      include: {
        organization: true,
        worker: true,
      },
    });

    if (updated.processingStatus === ReportProcessingStatus.COMPLETED) {
      await this.regenerateAndStorePdf(organizationId, updated);
      return this.findOne(organizationId, reportId);
    }

    return updated;
  }

  async verifyOtp(
    organizationId: string,
    reportId: string,
    otpCode: string,
  ) {
    const existing = await this.findOne(organizationId, reportId);
    if (existing.signatureStatus === OtpSignatureStatus.SIGNED_OTP) {
      return existing;
    }

    if (
      existing.processingStatus !== ReportProcessingStatus.COMPLETED ||
      !existing.otpCode
    ) {
      throw new BadRequestException(
        'El acta aún está en procesamiento o no tiene un código OTP vigente',
      );
    }

    const normalizedOtp = (otpCode ?? '').trim();
    if (!/^\d{6}$/.test(normalizedOtp)) {
      throw new BadRequestException(
        'El código OTP debe tener exactamente 6 dígitos numéricos',
      );
    }

    if (!this.safeEqual(normalizedOtp, existing.otpCode)) {
      throw new BadRequestException(
        'El código OTP ingresado no coincide con el enviado al trabajador',
      );
    }

    const updated = await this.prisma.safetyReport.update({
      where: { id: existing.id },
      data: {
        signatureStatus: OtpSignatureStatus.SIGNED_OTP,
        signedAt: new Date(),
      },
      include: {
        organization: true,
        worker: true,
      },
    });

    if (updated.processingStatus === ReportProcessingStatus.COMPLETED) {
      await this.regenerateAndStorePdf(organizationId, updated);
      return this.findOne(organizationId, reportId);
    }

    return updated;
  }

  async exportAuditZip(
    organizationId: string,
    startDate?: string,
    endDate?: string,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const parsedStart = this.parseDateOnly(startDate, 'startDate', false);
    const parsedEnd = this.parseDateOnly(endDate, 'endDate', true);

    if (
      parsedStart &&
      parsedEnd &&
      parsedStart.getTime() > parsedEnd.getTime()
    ) {
      throw new BadRequestException(
        'La fecha inicial (startDate) no puede ser posterior a la fecha final (endDate)',
      );
    }

    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
    });
    if (!organization) {
      throw new NotFoundException('Empresa no encontrada');
    }

    const [reports, workers] = await Promise.all([
      this.prisma.safetyReport.findMany({
        where: {
          organizationId,
          ...(parsedStart || parsedEnd
            ? {
                reportedAt: {
                  ...(parsedStart ? { gte: parsedStart } : {}),
                  ...(parsedEnd ? { lte: parsedEnd } : {}),
                },
              }
            : {}),
        },
        include: { worker: true },
        orderBy: { reportedAt: 'desc' },
      }),
      this.prisma.worker.findMany({
        where: { organizationId },
        orderBy: { fullName: 'asc' },
      }),
    ]);

    const zip = new JSZip();
    const folderMap: Record<string, string> = {
      EPP_DELIVERY: '01_Entregas_EPP',
      UNSAFE_CONDITION: '02_Condiciones_Inseguras',
      UNSAFE_ACT: '03_Inspecciones',
      NEAR_MISS: '03_Inspecciones',
    };
    const multimediaFolder = '04_Evidencias_Multimedia';

    for (const folder of [
      '01_Entregas_EPP',
      '02_Condiciones_Inseguras',
      '03_Inspecciones',
      multimediaFolder,
    ]) {
      zip.folder(folder);
    }

    const csvRows: string[][] = [
      [
        'Codigo_Acta',
        'Fecha_Reporte',
        'Tipo_Evento',
        'Nivel_Riesgo',
        'Estado_Gestion',
        'Firma_OTP',
        'Trabajador',
        'Cedula',
        'Cargo',
        'Ubicacion',
        'Titulo',
        'Hash_SHA256',
        'Categoria_Peligro_GTC45',
        'Fecha_Firma_OTP',
        'Accion_Recomendada',
        'Notas_Cierre',
        'Archivo_PDF',
        'Archivo_Evidencia',
        'ID_Mensaje_WhatsApp',
      ],
    ];

    for (const report of reports) {
      const reportType = String(report.reportType);
      const folder = folderMap[reportType] ?? '03_Inspecciones';
      const safeCode = this.safeFilename(report.reportCode) || report.id;

      let pdfBuffer: Buffer | null = null;
      if (report.pdfKey) {
        try {
          pdfBuffer = await this.storageService.getBuffer(report.pdfKey);
        } catch (error) {
          this.logger.warn(
            `No se pudo leer el PDF ${report.pdfKey} del reporte ${report.reportCode}: ${String(error)}`,
          );
        }
      }

      if (
        !pdfBuffer &&
        report.processingStatus === ReportProcessingStatus.COMPLETED
      ) {
        try {
          pdfBuffer = await this.renderPdfBuffer(
            report,
            organization,
            report.worker,
          );
          const pdfKey =
            report.pdfKey ||
            this.defaultPdfKey(organizationId, report.id, report.reportCode);
          await this.storageService.saveBuffer(
            pdfKey,
            pdfBuffer,
            'application/pdf',
          );
          if (!report.pdfKey) {
            await this.prisma.safetyReport.update({
              where: { id: report.id },
              data: { pdfKey },
            });
          }
        } catch (error) {
          this.logger.warn(
            `No se pudo regenerar el PDF del reporte ${report.reportCode}: ${String(error)}`,
          );
          pdfBuffer = null;
        }
      }

      let pdfFileName = '';
      if (pdfBuffer) {
        pdfFileName = `${folder}/${safeCode}.pdf`;
        zip.file(pdfFileName, pdfBuffer);
      }

      let mediaFileName = '';
      if (report.mediaKey) {
        try {
          const mediaBuf = await this.storageService.getBuffer(report.mediaKey);
          const ext = this.extensionFromMime(
            report.mediaMimeType,
            report.mediaKey,
          );
          mediaFileName = `${multimediaFolder}/${safeCode}_evidencia.${ext}`;
          zip.file(mediaFileName, mediaBuf);
        } catch (error) {
          this.logger.warn(
            `No se pudo incluir evidencia multimedia del reporte ${report.reportCode}: ${String(error)}`,
          );
        }
      }

      csvRows.push([
        report.reportCode,
        report.reportedAt.toISOString(),
        reportType,
        String(report.riskLevel),
        String(report.managementStatus),
        String(report.signatureStatus),
        this.csvEscape(report.worker.fullName),
        this.csvEscape(report.worker.documentNumber),
        this.csvEscape(report.worker.jobTitle),
        this.csvEscape(report.location ?? ''),
        this.csvEscape(report.title),
        report.evidenceHash ?? '',
        String(report.hazardCategory),
        report.signedAt ? report.signedAt.toISOString() : '',
        this.csvEscape(report.recommendedAction ?? ''),
        this.csvEscape(report.closureNotes ?? ''),
        pdfFileName,
        mediaFileName,
        this.csvEscape(report.whatsappMessageId ?? ''),
      ]);
    }

    const eppLabel: Record<EppComplianceStatus, string> = {
      UP_TO_DATE: 'Al dia',
      PENDING: 'Pendiente',
      EXPIRED: 'Vencido',
    };

    const workerCsvRows: string[][] = [
      [
        'Nombre_Completo',
        'Cedula',
        'WhatsApp',
        'Cargo',
        'Area',
        'Estado_EPP',
        'Ultima_Entrega_EPP',
        'Observaciones_EPP',
        'Estado_Trabajador',
      ],
      ...workers.map((w) => [
        this.csvEscape(w.fullName),
        this.csvEscape(w.documentNumber),
        this.csvEscape(`+${w.phoneNumber}`),
        this.csvEscape(w.jobTitle),
        this.csvEscape(w.area ?? ''),
        eppLabel[w.eppStatus],
        w.eppLastDeliveredAt ? w.eppLastDeliveredAt.toISOString() : '',
        this.csvEscape(w.eppNotes ?? ''),
        w.isActive ? 'Activo' : 'Inactivo',
      ]),
    ];

    const utf8Bom = '\uFEFF';
    zip.file(
      'Resumen_Auditoria_SGSST.csv',
      utf8Bom +
        csvRows.map((row) => row.join(';')).join('\n') +
        '\n',
    );
    zip.file(
      'Matriz_Trabajadores_EPP.csv',
      utf8Bom +
        workerCsvRows.map((row) => row.join(';')).join('\n') +
        '\n',
    );

    const buffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    const dateTag = this.formatBogotaDateOnly(new Date());
    const safeNit =
      organization.nit.replace(/[^a-zA-Z0-9-]/g, '') || 'SIN_NIT';
    return {
      buffer,
      filename: `Auditoria_SGSST_${safeNit}_${dateTag}.zip`,
    };
  }

  async getPdfBuffer(
    organizationId: string,
    reportId: string,
  ): Promise<{ buffer: Buffer; filename: string }> {
    let report = await this.findOne(organizationId, reportId);
    if (
      !report.pdfKey &&
      report.processingStatus !== ReportProcessingStatus.COMPLETED
    ) {
      throw new NotFoundException(
        'El acta PDF aún está en proceso o no ha sido generada',
      );
    }

    if (!report.pdfKey) {
      await this.regenerateAndStorePdf(organizationId, report);
      report = await this.findOne(organizationId, reportId);
    }

    if (!report.pdfKey) {
      throw new NotFoundException(
        'El acta PDF aún está en proceso o no ha sido generada',
      );
    }

    try {
      const buffer = await this.storageService.getBuffer(report.pdfKey);
      return { buffer, filename: `${report.reportCode}.pdf` };
    } catch (error) {
      if (report.processingStatus === ReportProcessingStatus.COMPLETED) {
        const regeneratedKey = await this.regenerateAndStorePdf(
          organizationId,
          report,
        );
        const buffer = await this.storageService.getBuffer(regeneratedKey);
        return { buffer, filename: `${report.reportCode}.pdf` };
      }
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new NotFoundException('No se pudo recuperar el acta PDF almacenada');
    }
  }

  async getMediaBuffer(
    organizationId: string,
    reportId: string,
  ): Promise<{ buffer: Buffer; contentType: string }> {
    const report = await this.findOne(organizationId, reportId);
    if (!report.mediaKey) {
      throw new NotFoundException(
        'Este reporte no tiene evidencia multimedia adjunta',
      );
    }
    const buffer = await this.storageService.getBuffer(report.mediaKey);
    const contentType =
      report.mediaMimeType ||
      this.mimeFromExtension(this.getFileExtension(report.mediaKey));
    return {
      buffer,
      contentType,
    };
  }

  async simulateIncomingReport(
    organizationId: string,
    dto: SimulateReportDto,
    file?: Express.Multer.File,
  ) {
    const hasFile = Boolean(file && file.buffer && file.buffer.length > 0);
    const trimmedText = dto.text?.trim();
    if (!trimmedText && !hasFile) {
      throw new BadRequestException(
        'Debes enviar un texto o adjuntar una imagen/nota de voz para simular el reporte',
      );
    }
    if (file && !hasFile) {
      throw new BadRequestException('El archivo adjunto está vacío');
    }
    if (
      hasFile &&
      file &&
      !file.mimetype.startsWith('image/') &&
      !file.mimetype.startsWith('audio/')
    ) {
      throw new BadRequestException(
        'Solo se permiten imágenes o notas de voz como evidencia del reporte',
      );
    }

    const worker = await this.prisma.worker.findFirst({
      where: {
        id: dto.workerId,
        organizationId,
        isActive: true,
      },
    });
    if (!worker) {
      throw new NotFoundException(
        'Trabajador activo no encontrado en esta empresa',
      );
    }

    const year = new Date().getFullYear();
    const count = await this.prisma.safetyReport.count({
      where: { organizationId },
    });
    const reportCode = `RCI-${year}-${String(count + 1).padStart(4, '0')}`;

    let created = await this.prisma.safetyReport.create({
      data: {
        organizationId,
        workerId: worker.id,
        reportCode,
        sourceChannel: ReportSourceChannel.WEB_SIMULATOR,
        processingStatus: ReportProcessingStatus.PENDING,
        title: 'Procesando reporte simulado...',
        rawMessage: trimmedText || undefined,
        mediaMimeType: hasFile && file ? file.mimetype : undefined,
      },
    });

    let localMediaKey: string | undefined;
    if (hasFile && file) {
      const ext = this.extensionFromMime(file.mimetype, file.originalname);
      localMediaKey = `reports/${organizationId}/${created.id}/evidence.${ext}`;
      await this.storageService.saveBuffer(
        localMediaKey,
        file.buffer,
        file.mimetype,
      );
      created = await this.prisma.safetyReport.update({
        where: { id: created.id },
        data: { mediaKey: localMediaKey },
      });
    }

    await this.reportsQueue.add(
      'process-safety-report',
      {
        reportId: created.id,
        organizationId,
        workerId: worker.id,
        workerPhone: worker.phoneNumber,
        sourceChannel: ReportSourceChannel.WEB_SIMULATOR,
        rawText: trimmedText,
        localMediaKey,
        mediaMimeType: hasFile && file ? file.mimetype : undefined,
        sendWhatsAppReply: false,
      },
      {
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: 100,
        removeOnFail: 200,
      },
    );

    return created;
  }

  private async regenerateAndStorePdf(
    organizationId: string,
    report: ReportWithRelations,
  ): Promise<string> {
    const pdfBuffer = await this.renderPdfBuffer(
      report,
      report.organization,
      report.worker,
    );

    const pdfKey =
      report.pdfKey ||
      this.defaultPdfKey(organizationId, report.id, report.reportCode);
    await this.storageService.saveBuffer(pdfKey, pdfBuffer, 'application/pdf');

    if (report.pdfKey !== pdfKey) {
      await this.prisma.safetyReport.update({
        where: { id: report.id },
        data: { pdfKey },
      });
    }
    return pdfKey;
  }

  private async renderPdfBuffer(
    report: SafetyReport,
    organization: Organization,
    worker: Worker,
  ): Promise<Buffer> {
    let imageBuffer: Buffer | null = null;
    const mediaLooksLikeImage =
      report.mediaMimeType?.startsWith('image/') ||
      (!!report.mediaKey &&
        /\.(jpe?g|png|webp)$/i.test(report.mediaKey ?? ''));
    if (report.mediaKey && mediaLooksLikeImage) {
      try {
        imageBuffer = await this.storageService.getBuffer(report.mediaKey);
      } catch {
        imageBuffer = null;
      }
    }

    return this.pdfService.generateSafetyReportPdf({
      report,
      organization,
      worker,
      imageBuffer,
    });
  }

  private defaultPdfKey(
    organizationId: string,
    reportId: string,
    reportCode: string,
  ): string {
    return `reports/${organizationId}/${reportId}/${this.safeFilename(reportCode) || reportId}.pdf`;
  }

  private parseDateOnly(
    value: string | undefined,
    fieldName: string,
    endOfDay: boolean,
  ): Date | undefined {
    if (value === undefined || value === null) {
      return undefined;
    }
    if (typeof value !== 'string') {
      throw new BadRequestException(
        `${fieldName} inválida: usa formato YYYY-MM-DD`,
      );
    }
    const trimmed = value.trim();
    if (!trimmed) {
      return undefined;
    }
    if (!DATE_ONLY_REGEX.test(trimmed)) {
      throw new BadRequestException(
        `${fieldName} inválida: usa formato YYYY-MM-DD`,
      );
    }

    const [year, month, day] = trimmed.split('-').map(Number);
    const parsed = new Date(
      Date.UTC(
        year,
        month - 1,
        day,
        endOfDay ? 23 : 0,
        endOfDay ? 59 : 0,
        endOfDay ? 59 : 0,
        endOfDay ? 999 : 0,
      ),
    );
    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() !== month - 1 ||
      parsed.getUTCDate() !== day
    ) {
      throw new BadRequestException(
        `${fieldName} inválida: la fecha no existe en el calendario`,
      );
    }
    return parsed;
  }

  private safeEqual(a: string, b: string): boolean {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) {
      return false;
    }
    return crypto.timingSafeEqual(bufA, bufB);
  }

  private csvEscape(value: string): string {
    const clean = value.replace(/\r?\n/g, ' ').replace(/"/g, '""');
    return `"${clean}"`;
  }

  private safeFilename(value: string): string {
    return value
      .trim()
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .replace(/_{2,}/g, '_');
  }

  private extensionFromMime(
    mimeType: string | null | undefined,
    fallbackName: string,
  ): string {
    const clean = (mimeType ?? '').split(';')[0].trim().toLowerCase();
    const map: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/jpg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'audio/ogg': 'ogg',
      'audio/opus': 'ogg',
      'audio/mpeg': 'mp3',
      'audio/mp4': 'm4a',
      'audio/wav': 'wav',
      'audio/webm': 'webm',
    };
    if (map[clean]) {
      return map[clean];
    }
    const fromName = fallbackName.split('?')[0].split('.').pop() ?? '';
    if (/^[a-zA-Z0-9]{2,5}$/.test(fromName)) {
      return fromName.toLowerCase();
    }
    return 'bin';
  }

  private getFileExtension(key: string): string {
    const ext = key.split('?')[0].split('.').pop() ?? '';
    return ext.toLowerCase();
  }

  private mimeFromExtension(ext: string): string {
    const map: Record<string, string> = {
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      png: 'image/png',
      webp: 'image/webp',
      gif: 'image/gif',
      ogg: 'audio/ogg',
      opus: 'audio/ogg',
      mp3: 'audio/mpeg',
      m4a: 'audio/mp4',
      wav: 'audio/wav',
      webm: 'audio/webm',
      pdf: 'application/pdf',
    };
    return map[ext] ?? 'application/octet-stream';
  }

  private formatBogotaDateOnly(date: Date): string {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Bogota',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const year = parts.find((p) => p.type === 'year')?.value ?? '0000';
    const month = parts.find((p) => p.type === 'month')?.value ?? '01';
    const day = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${year}-${month}-${day}`;
  }
}
