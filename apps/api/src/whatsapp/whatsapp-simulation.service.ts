import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  ReportProcessingStatus,
  ReportSourceChannel,
} from '@prisma/client';
import { Queue } from 'bullmq';
import { PrismaService } from '../common/prisma/prisma.service';
import { StorageService } from '../common/storage/storage.service';
import { SAFETY_REPORTS_QUEUE } from './whatsapp.service';
import { SafetyReportJobPayload } from './whatsapp.types';

const MAX_SIMULATION_FILE_BYTES = 10 * 1024 * 1024;

export interface SimulateWhatsappReportInput {
  workerId: string;
  text?: string;
}

/**
 * Lógica reutilizable del simulador Zero-Friction (texto / archivo / trabajador).
 * Mantiene el mismo contrato de datos que `POST /organizations/:organizationId/reports/simulate`
 * del modal web, para que el processor de reportes lo procese igual que WhatsApp.
 */
@Injectable()
export class WhatsappSimulationService {
  private readonly logger = new Logger(WhatsappSimulationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: StorageService,
    @InjectQueue(SAFETY_REPORTS_QUEUE)
    private readonly reportsQueue: Queue<SafetyReportJobPayload>,
  ) {}

  async simulateIncomingReport(
    organizationId: string,
    input: SimulateWhatsappReportInput,
    file?: Express.Multer.File,
  ) {
    const trimmedText = input.text?.trim();
    if (!trimmedText && !file) {
      throw new BadRequestException(
        'Debes enviar un texto o adjuntar una imagen/nota de voz para simular el reporte',
      );
    }

    if (file) {
      this.validateSimulationFile(file);
    }

    const worker = await this.prisma.worker.findFirst({
      where: {
        id: input.workerId,
        organizationId,
        isActive: true,
      },
    });
    if (!worker) {
      throw new NotFoundException(
        'Trabajador activo no encontrado en esta empresa',
      );
    }

    const mediaMimeType = file
      ? this.normalizeMimeType(file.mimetype)
      : undefined;

    const created = await this.createSimulatedReport(
      organizationId,
      worker.id,
      trimmedText,
      mediaMimeType,
    );

    let localMediaKey: string | undefined;
    if (file && mediaMimeType) {
      const ext = this.extensionFromMime(mediaMimeType);
      localMediaKey = `reports/${organizationId}/${created.id}/evidence.${ext}`;
      await this.storageService.saveBuffer(
        localMediaKey,
        file.buffer,
        mediaMimeType,
      );
      await this.prisma.safetyReport.update({
        where: { id: created.id },
        data: {
          mediaKey: localMediaKey,
          mediaMimeType,
        },
      });
    }

    try {
      await this.reportsQueue.add(
        'process-safety-report',
        {
          reportId: created.id,
          organizationId,
          workerId: worker.id,
          workerPhone: worker.phoneNumber,
          sourceChannel: ReportSourceChannel.WEB_SIMULATOR,
          rawText: trimmedText || undefined,
          localMediaKey,
          mediaMimeType,
          sendWhatsAppReply: false,
        },
        {
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
          removeOnComplete: 100,
          removeOnFail: 200,
        },
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `No se pudo encolar reporte simulado ${created.id}: ${message}`,
      );
      await this.prisma.safetyReport
        .update({
          where: { id: created.id },
          data: {
            processingStatus: ReportProcessingStatus.FAILED,
            processingError: `No se pudo encolar procesamiento: ${message}`.slice(
              0,
              500,
            ),
          },
        })
        .catch(() => undefined);
      throw error;
    }

    return created;
  }

  private async createSimulatedReport(
    organizationId: string,
    workerId: string,
    text: string | undefined,
    mediaMimeType: string | undefined,
  ) {
    const year = new Date().getFullYear();

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const count = await this.prisma.safetyReport.count({
        where: { organizationId },
      });
      const reportCode = `RCI-${year}-${String(count + 1).padStart(4, '0')}`;

      try {
        return await this.prisma.safetyReport.create({
          data: {
            organizationId,
            workerId,
            reportCode,
            sourceChannel: ReportSourceChannel.WEB_SIMULATOR,
            processingStatus: ReportProcessingStatus.PENDING,
            title: 'Procesando reporte simulado...',
            rawMessage: text,
            mediaMimeType,
          },
        });
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002' &&
          attempt < 2
        ) {
          this.logger.warn(
            `Colisión de reportCode ${reportCode}; reintentando generación`,
          );
          continue;
        }
        throw error;
      }
    }

    throw new Error('No se pudo generar un código único para el reporte simulado');
  }

  private validateSimulationFile(file: Express.Multer.File): void {
    if (!file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('El archivo adjunto está vacío');
    }
    if (
      (file.size && file.size > MAX_SIMULATION_FILE_BYTES) ||
      file.buffer.length > MAX_SIMULATION_FILE_BYTES
    ) {
      throw new BadRequestException(
        'El archivo excede el tamaño máximo permitido de 10 MB',
      );
    }

    const mimeType = this.normalizeMimeType(file.mimetype);
    if (!mimeType.startsWith('image/') && !mimeType.startsWith('audio/')) {
      throw new BadRequestException(
        'Solo se permiten archivos de imagen (JPG/PNG/WEBP) o nota de voz (OGG/MP3)',
      );
    }
  }

  private normalizeMimeType(mimeType: string): string {
    return (mimeType ?? '').split(';')[0].trim().toLowerCase();
  }

  private extensionFromMime(mimeType: string): string {
    const map: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/jpg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'audio/ogg': 'ogg',
      'audio/opus': 'ogg',
      'audio/mpeg': 'mp3',
      'audio/mp3': 'mp3',
      'audio/mp4': 'm4a',
      'audio/m4a': 'm4a',
      'audio/x-m4a': 'm4a',
      'audio/wav': 'wav',
      'audio/x-wav': 'wav',
      'audio/webm': 'webm',
      'audio/aac': 'aac',
      'audio/amr': 'amr',
    };
    if (map[mimeType]) {
      return map[mimeType];
    }
    const subtype = mimeType.split('/')[1]?.replace(/[^a-z0-9]/gi, '');
    return subtype || 'bin';
  }
}
