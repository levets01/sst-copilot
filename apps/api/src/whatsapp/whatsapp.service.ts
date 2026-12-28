import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  OtpSignatureStatus,
  Prisma,
  ReportProcessingStatus,
  ReportSourceChannel,
} from '@prisma/client';
import { Queue } from 'bullmq';
import * as crypto from 'crypto';
import { PrismaService } from '../common/prisma/prisma.service';
import { StorageService } from '../common/storage/storage.service';
import { normalizeColombianPhone } from '../common/utils/phone.util';
import { PdfService } from '../pdf/pdf.service';
import {
  SafetyReportJobPayload,
  WhatsAppIncomingMessage,
  WhatsAppWebhookPayload,
} from './whatsapp.types';

export const SAFETY_REPORTS_QUEUE = 'safety-reports';

const OTP_CODE_PATTERN = /^\d{6}$/;

const MAX_MEDIA_BYTES: Record<'audio' | 'image', number> = {
  audio: 16 * 1024 * 1024, // Límite WhatsApp Cloud API para audio: 16 MB
  image: 5 * 1024 * 1024, // Límite WhatsApp Cloud API para imagen: 5 MB
};

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/ogg',
  'audio/opus',
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/wav',
  'audio/x-wav',
  'audio/webm',
  'audio/aac',
  'audio/amr',
]);

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export interface DownloadedWhatsAppMedia {
  buffer: Buffer;
  mimeType: string;
}

export interface StoredWhatsAppMedia extends DownloadedWhatsAppMedia {
  storageKey: string;
  sizeBytes: number;
}

@Injectable()
export class WhatsappService {
  private readonly logger = new Logger(WhatsappService.name);
  private readonly apiVersion: string;
  private readonly phoneNumberId: string;
  private readonly accessToken: string;
  private readonly verifyToken: string;
  private readonly appSecret: string;
  private readonly isProduction: boolean;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    @InjectQueue(SAFETY_REPORTS_QUEUE)
    private readonly reportsQueue: Queue<SafetyReportJobPayload>,
    private readonly storageService: StorageService,
    private readonly pdfService: PdfService,
  ) {
    this.apiVersion = this.configService.get<string>(
      'WHATSAPP_API_VERSION',
      'v21.0',
    );
    this.phoneNumberId = this.configService
      .get<string>('WHATSAPP_PHONE_NUMBER_ID', '')
      .trim();
    this.accessToken = this.configService
      .get<string>('WHATSAPP_ACCESS_TOKEN', '')
      .trim();
    this.verifyToken = this.configService
      .get<string>('WHATSAPP_VERIFY_TOKEN', '')
      .trim();
    this.appSecret = this.configService
      .get<string>('WHATSAPP_APP_SECRET', '')
      .trim();
    this.isProduction =
      this.configService.get<string>('NODE_ENV', 'development') ===
      'production';
  }

  verifyChallenge(mode?: string, token?: string, challenge?: string): string {
    if (
      mode === 'subscribe' &&
      token &&
      this.verifyToken &&
      this.safeEqual(token, this.verifyToken) &&
      challenge
    ) {
      return challenge;
    }
    throw new UnauthorizedException('Verificación de webhook WhatsApp inválida');
  }

  verifyWebhookSignature(
    rawBody: Buffer | undefined,
    signatureHeader?: string,
  ): void {
    if (!this.appSecret) {
      if (this.isProduction) {
        throw new UnauthorizedException(
          'WHATSAPP_APP_SECRET no configurado en producción',
        );
      }
      this.logger.warn(
        'WHATSAPP_APP_SECRET no configurado: omitiendo validación HMAC en desarrollo',
      );
      return;
    }

    if (!rawBody || !signatureHeader || !signatureHeader.startsWith('sha256=')) {
      throw new UnauthorizedException('Firma X-Hub-Signature-256 ausente o inválida');
    }

    const expectedHex = crypto
      .createHmac('sha256', this.appSecret)
      .update(rawBody)
      .digest('hex');
    const receivedHex = signatureHeader.slice('sha256='.length).trim();

    if (!/^[a-f0-9]{64}$/i.test(receivedHex)) {
      throw new UnauthorizedException('Firma HMAC de WhatsApp inválida');
    }

    if (!this.safeEqual(receivedHex.toLowerCase(), expectedHex)) {
      throw new UnauthorizedException('Firma HMAC de WhatsApp inválida');
    }
  }

  async handleIncomingWebhook(payload: WhatsAppWebhookPayload): Promise<{
    processed: number;
  }> {
    if (!payload || payload.object !== 'whatsapp_business_account') {
      return { processed: 0 };
    }

    let processed = 0;

    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const messages = change.value?.messages ?? [];
        for (const message of messages) {
          if (!message?.id || !message?.from) {
            this.logger.warn('Mensaje WhatsApp entrante sin id o remitente; ignorado');
            continue;
          }
          try {
            const accepted = await this.enqueueIncomingMessage(message);
            if (accepted) {
              processed += 1;
            }
          } catch (error) {
            // Un mensaje defectuoso no debe tumbar el webhook ni el proceso.
            this.logger.error(
              `Error procesando mensaje WhatsApp ${message.id}: ${
                error instanceof Error ? error.message : String(error)
              }`,
            );
          }
        }
      }
    }

    return { processed };
  }

  /**
   * Descarga un archivo multimedia desde Meta Graph API validando tipo y tamaño.
   * Se mantiene la firma pública para el processor de reportes.
   */
  async downloadMedia(mediaId: string): Promise<DownloadedWhatsAppMedia> {
    const cleanMediaId = mediaId?.trim();
    if (!cleanMediaId) {
      throw new Error('ID de media WhatsApp vacío');
    }
    if (!this.accessToken) {
      throw new Error(
        'WHATSAPP_ACCESS_TOKEN no configurado para descargar media',
      );
    }

    try {
      const metaUrl = `https://graph.facebook.com/${this.apiVersion}/${encodeURIComponent(cleanMediaId)}`;
      const metaRes = await fetch(metaUrl, {
        headers: { Authorization: `Bearer ${this.accessToken}` },
        signal: AbortSignal.timeout(15000),
      });

      if (!metaRes.ok) {
        const detail = await this.safeReadResponseText(metaRes);
        throw new Error(
          `Error consultando metadata de media Meta (${metaRes.status})${
            detail ? `: ${detail}` : ''
          }`,
        );
      }

      let metaJson: { url?: string; mime_type?: string };
      try {
        metaJson = (await metaRes.json()) as {
          url?: string;
          mime_type?: string;
        };
      } catch {
        throw new Error('Meta Graph API devolvió metadata de media inválida');
      }

      const mediaUrl = metaJson.url?.trim();
      if (!mediaUrl) {
        throw new Error('Meta Graph API no devolvió URL de descarga de media');
      }

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(mediaUrl);
      } catch {
        throw new Error('Meta Graph API devolvió URL de media malformada');
      }
      if (parsedUrl.protocol !== 'https:') {
        throw new Error('URL de media Meta inválida (se requiere HTTPS)');
      }

      const fileRes = await fetch(parsedUrl.toString(), {
        headers: { Authorization: `Bearer ${this.accessToken}` },
        signal: AbortSignal.timeout(25000),
      });

      if (!fileRes.ok) {
        const detail = await this.safeReadResponseText(fileRes);
        throw new Error(
          `Error descargando archivo binario desde Meta (${fileRes.status})${
            detail ? `: ${detail}` : ''
          }`,
        );
      }

      const metadataMime = this.normalizeMimeType(metaJson.mime_type);
      const responseMime = this.normalizeMimeType(
        fileRes.headers?.get('content-type') ?? undefined,
      );
      const mimeType = this.resolveMediaMimeType(metadataMime, responseMime);
      const mediaKind = this.mediaKindFromMimeType(mimeType);

      if (!mediaKind) {
        throw new Error(
          `Tipo de media WhatsApp no soportado: ${mimeType || 'desconocido'}`,
        );
      }

      const maxBytes = MAX_MEDIA_BYTES[mediaKind];
      const declaredLength = Number(fileRes.headers?.get('content-length'));
      if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
        await this.cancelResponseBody(fileRes);
        throw new Error(
          `Media WhatsApp excede el tamaño máximo permitido (${Math.round(
            maxBytes / (1024 * 1024),
          )} MB)`,
        );
      }

      const buffer = await this.readBoundedResponseBody(fileRes, maxBytes);
      if (buffer.length === 0) {
        throw new Error('Meta devolvió un archivo multimedia vacío');
      }
      if (buffer.length > maxBytes) {
        throw new Error(
          `Media WhatsApp excede el tamaño máximo permitido (${Math.round(
            maxBytes / (1024 * 1024),
          )} MB)`,
        );
      }

      return { buffer, mimeType };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Fallo descargando media ${cleanMediaId}: ${message}`);
      throw error instanceof Error ? error : new Error(message);
    }
  }

  /**
   * Descarga la evidencia desde Meta y la persiste con StorageService.
   * Disponible para el processor/otros servicios sin acoplarlos al storage.
   */
  async downloadAndStoreMedia(
    mediaId: string,
    params: { organizationId: string; reportId: string },
  ): Promise<StoredWhatsAppMedia> {
    const downloaded = await this.downloadMedia(mediaId);
    const ext = this.extensionFromMime(downloaded.mimeType);
    const key = `reports/${params.organizationId}/${params.reportId}/evidence.${ext}`;
    const storageKey = await this.storageService.saveBuffer(
      key,
      downloaded.buffer,
      downloaded.mimeType,
    );
    return {
      ...downloaded,
      storageKey,
      sizeBytes: downloaded.buffer.length,
    };
  }

  async sendTextMessage(to: string, body: string): Promise<void> {
    if (!this.accessToken || !this.phoneNumberId) {
      this.logger.log(
        `[WhatsApp Simulado -> ${to}]: ${body.replace(/\n/g, ' | ')}`,
      );
      return;
    }

    const url = `https://graph.facebook.com/${this.apiVersion}/${this.phoneNumberId}/messages`;
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to,
          type: 'text',
          text: { body },
        }),
        signal: AbortSignal.timeout(15000),
      });

      if (!response.ok) {
        const errorText = await this.safeReadResponseText(response);
        this.logger.error(
          `Error enviando respuesta WhatsApp (${response.status}): ${errorText}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Error de red enviando mensaje WhatsApp a ${to}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /** Genera un código OTP numérico de 6 dígitos consistente con el reporte y la UI. */
  generateOtpCode(): string {
    return String(crypto.randomInt(100000, 1000000));
  }

  /** Envía el código OTP de firma digital al trabajador por WhatsApp. */
  async sendOtpCode(
    to: string,
    reportCode: string,
    otpCode: string,
  ): Promise<void> {
    const code = otpCode.trim();
    if (!OTP_CODE_PATTERN.test(code)) {
      throw new Error('El código OTP debe tener exactamente 6 dígitos');
    }

    const message = [
      `📋 *Acta SG-SST ${reportCode}*`,
      `Tu reporte fue registrado. Para firmar digitalmente responde únicamente con este código de 6 dígitos: *${code}*`,
      '',
      'Si no reconoces este reporte, ignora este mensaje y avisa al encargado SST.',
    ].join('\n');

    await this.sendTextMessage(to, message);
  }

  /** Confirma al trabajador que su firma OTP quedó registrada. */
  async sendOtpConfirmation(
    to: string,
    reportCode: string,
    signedAt: Date = new Date(),
  ): Promise<void> {
    const formattedDate = new Intl.DateTimeFormat('es-CO', {
      timeZone: 'America/Bogota',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(signedAt);

    await this.sendTextMessage(
      to,
      `✅ Firma OTP verificada para el acta *${reportCode}* el ${formattedDate} (hora Colombia). El registro quedó firmado digitalmente para auditoría SG-SST.`,
    );
  }

  private async enqueueIncomingMessage(
    message: WhatsAppIncomingMessage,
  ): Promise<boolean> {
    const normalizedPhone = normalizeColombianPhone(message.from);
    if (!normalizedPhone) {
      return false;
    }

    // Idempotencia temprana: Meta puede reenviar el mismo message.id.
    const existing = await this.prisma.safetyReport.findUnique({
      where: { whatsappMessageId: message.id },
      select: { id: true },
    });
    if (existing) {
      this.logger.debug(`Mensaje duplicado ignorado: ${message.id}`);
      return false;
    }

    const worker = await this.prisma.worker.findUnique({
      where: { phoneNumber: normalizedPhone },
      include: { organization: true },
    });

    if (!worker || !worker.isActive || !worker.organization.isActive) {
      await this.sendTextMessage(
        normalizedPhone,
        'Hola. Tu número no está habilitado en Copiloto SG-SST. Por favor solicita al encargado SST de tu empresa que te registre en el sistema.',
      );
      return false;
    }

    let sourceChannel: ReportSourceChannel;
    let rawText: string | undefined;
    let whatsappMediaId: string | undefined;
    let mediaMimeType: string | undefined;

    if (message.type === 'text' && message.text?.body !== undefined) {
      const trimmedBody = message.text.body.trim();

      if (OTP_CODE_PATTERN.test(trimmedBody)) {
        const pendingOtpReport = await this.prisma.safetyReport.findFirst({
          where: {
            organizationId: worker.organizationId,
            workerId: worker.id,
            signatureStatus: OtpSignatureStatus.PENDING_OTP,
            otpCode: trimmedBody,
          },
          orderBy: { reportedAt: 'desc' },
        });

        if (!pendingOtpReport) {
          await this.sendTextMessage(
            normalizedPhone,
            'El código OTP ingresado no es válido o no corresponde a un reporte pendiente de firma. Verifica el código recibido o solicita uno nuevo al encargado SST.',
          );
          return false;
        }

        const signedAt = new Date();
        const updateResult = await this.prisma.safetyReport.updateMany({
          where: {
            id: pendingOtpReport.id,
            organizationId: worker.organizationId,
            workerId: worker.id,
            signatureStatus: OtpSignatureStatus.PENDING_OTP,
            otpCode: trimmedBody,
          },
          data: {
            signatureStatus: OtpSignatureStatus.SIGNED_OTP,
            signedAt,
          },
        });

        if (updateResult.count === 0) {
          await this.sendTextMessage(
            normalizedPhone,
            'Este código OTP ya fue utilizado o el acta ya se encuentra firmada.',
          );
          return false;
        }

        try {
          await this.regenerateSignedPdf(
            pendingOtpReport.id,
            worker.organizationId,
          );
        } catch (error) {
          this.logger.error(
            `No se pudo regenerar el PDF firmado del reporte ${pendingOtpReport.reportCode}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        }

        await this.sendOtpConfirmation(
          normalizedPhone,
          pendingOtpReport.reportCode,
          signedAt,
        );
        return true;
      }

      if (!trimmedBody) {
        await this.sendTextMessage(
          normalizedPhone,
          'Recibí un mensaje vacío. Describe la condición o acto inseguro que deseas reportar o envía una foto/nota de voz.',
        );
        return false;
      }

      sourceChannel = ReportSourceChannel.WHATSAPP_TEXT;
      rawText = trimmedBody;
    } else if (message.type === 'audio' && message.audio?.id) {
      sourceChannel = ReportSourceChannel.WHATSAPP_AUDIO;
      whatsappMediaId = message.audio.id;
      mediaMimeType = message.audio.mime_type ?? 'audio/ogg';
    } else if (message.type === 'image' && message.image?.id) {
      sourceChannel = ReportSourceChannel.WHATSAPP_IMAGE;
      whatsappMediaId = message.image.id;
      mediaMimeType = message.image.mime_type ?? 'image/jpeg';
      rawText = message.image.caption?.trim() || undefined;
    } else {
      await this.sendTextMessage(
        normalizedPhone,
        'Por ahora solo procesamos mensajes de texto, notas de voz o fotografías de condiciones/actos inseguros. Por favor envía uno de estos formatos.',
      );
      return false;
    }

    const reportedAt = message.timestamp
      ? new Date(Number(message.timestamp) * 1000)
      : new Date();

    const reportCode = await this.generateNextReportCode(worker.organizationId);

    try {
      const created = await this.prisma.safetyReport.create({
        data: {
          organizationId: worker.organizationId,
          workerId: worker.id,
          reportCode,
          whatsappMessageId: message.id,
          sourceChannel,
          processingStatus: ReportProcessingStatus.PENDING,
          title: 'Procesando reporte SG-SST...',
          rawMessage: rawText,
          mediaMimeType,
          reportedAt: Number.isNaN(reportedAt.getTime())
            ? new Date()
            : reportedAt,
        },
      });

      try {
        await this.reportsQueue.add(
          'process-safety-report',
          {
            reportId: created.id,
            organizationId: worker.organizationId,
            workerId: worker.id,
            workerPhone: normalizedPhone,
            sourceChannel,
            rawText,
            whatsappMediaId,
            mediaMimeType,
            sendWhatsAppReply: true,
          },
          {
            attempts: 3,
            backoff: { type: 'exponential', delay: 5000 },
            removeOnComplete: 100,
            removeOnFail: 200,
          },
        );
      } catch (queueError) {
        const messageText =
          queueError instanceof Error ? queueError.message : String(queueError);
        this.logger.error(
          `No se pudo encolar reporte ${created.id}: ${messageText}`,
        );
        await this.prisma.safetyReport
          .update({
            where: { id: created.id },
            data: {
              processingStatus: ReportProcessingStatus.FAILED,
              processingError: `No se pudo encolar procesamiento: ${messageText}`.slice(
                0,
                500,
              ),
            },
          })
          .catch(() => undefined);
        return false;
      }

      return true;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        this.logger.debug(`Colisión idempotente ignorada para ${message.id}`);
        return false;
      }
      throw error;
    }
  }

  /**
   * Regenera y reemplaza el PDF del acta cuando la firma OTP se confirma
   * respondiendo directamente por WhatsApp, para que el sello firmado quede
   * estampado en el documento almacenado.
   */
  private async regenerateSignedPdf(
    reportId: string,
    organizationId: string,
  ): Promise<void> {
    const report = await this.prisma.safetyReport.findUnique({
      where: { id: reportId },
      include: {
        organization: true,
        worker: true,
      },
    });
    if (
      !report ||
      report.processingStatus !== ReportProcessingStatus.COMPLETED
    ) {
      return;
    }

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

    const pdfBuffer = await this.pdfService.generateSafetyReportPdf({
      report,
      organization: report.organization,
      worker: report.worker,
      imageBuffer,
    });

    const safeCode = report.reportCode.replace(/[^a-zA-Z0-9_-]/g, '') || report.id;
    const pdfKey =
      report.pdfKey ||
      `reports/${organizationId}/${report.id}/${safeCode}.pdf`;
    await this.storageService.saveBuffer(pdfKey, pdfBuffer, 'application/pdf');

    if (report.pdfKey !== pdfKey) {
      await this.prisma.safetyReport.update({
        where: { id: report.id },
        data: { pdfKey },
      });
    }
  }

  private async generateNextReportCode(organizationId: string): Promise<string> {
    const year = new Date().getFullYear();
    const count = await this.prisma.safetyReport.count({
      where: { organizationId },
    });
    const seq = String(count + 1).padStart(4, '0');
    return `RCI-${year}-${seq}`;
  }

  private normalizeMimeType(mimeType?: string): string {
    return (mimeType ?? '').split(';')[0].trim().toLowerCase();
  }

  private resolveMediaMimeType(
    metadataMime: string,
    responseMime: string,
  ): string {
    if (
      ALLOWED_AUDIO_MIME_TYPES.has(responseMime) ||
      ALLOWED_IMAGE_MIME_TYPES.has(responseMime)
    ) {
      return responseMime;
    }
    if (
      ALLOWED_AUDIO_MIME_TYPES.has(metadataMime) ||
      ALLOWED_IMAGE_MIME_TYPES.has(metadataMime)
    ) {
      return metadataMime;
    }
    return responseMime || metadataMime || 'application/octet-stream';
  }

  private mediaKindFromMimeType(
    mimeType: string,
  ): 'audio' | 'image' | null {
    if (ALLOWED_AUDIO_MIME_TYPES.has(mimeType)) {
      return 'audio';
    }
    if (ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
      return 'image';
    }
    return null;
  }

  private extensionFromMime(mimeType: string): string {
    const map: Record<string, string> = {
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
      'image/jpeg': 'jpg',
      'image/jpg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
    };
    return map[mimeType] ?? 'bin';
  }

  private async readBoundedResponseBody(
    response: Response,
    maxBytes: number,
  ): Promise<Buffer> {
    const body = response.body;
    if (!body || typeof body.getReader !== 'function') {
      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      if (buffer.length > maxBytes) {
        throw new Error(
          `Media WhatsApp excede el tamaño máximo permitido (${Math.round(
            maxBytes / (1024 * 1024),
          )} MB)`,
        );
      }
      return buffer;
    }

    const reader = body.getReader();
    const chunks: Buffer[] = [];
    let total = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        if (!value) {
          continue;
        }
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new Error(
            `Media WhatsApp excede el tamaño máximo permitido (${Math.round(
              maxBytes / (1024 * 1024),
            )} MB)`,
          );
        }
        chunks.push(Buffer.from(value));
      }
    } finally {
      reader.releaseLock();
    }
    return Buffer.concat(chunks);
  }

  private async cancelResponseBody(response: Response): Promise<void> {
    try {
      await response.body?.cancel?.();
    } catch {
      // ignore
    }
  }

  private async safeReadResponseText(response: Response): Promise<string> {
    try {
      const text = await response.text();
      return text.slice(0, 300);
    } catch {
      return '';
    }
  }

  private safeEqual(a: string, b: string): boolean {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) {
      return false;
    }
    return crypto.timingSafeEqual(bufA, bufB);
  }
}
