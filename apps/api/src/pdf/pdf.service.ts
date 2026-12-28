import { Injectable, Logger } from '@nestjs/common';
import {
  ArlRiskLevel,
  EppComplianceStatus,
  HazardCategory,
  Organization,
  OtpSignatureStatus,
  ReportManagementStatus,
  ReportSourceChannel,
  SafetyReport,
  SafetyReportType,
  SafetyRiskLevel,
  Worker,
} from '@prisma/client';
import PDFDocument from 'pdfkit';
import { StorageService } from '../common/storage/storage.service';

export interface PdfGenerationPayload {
  report: SafetyReport;
  organization: Organization;
  worker: Worker;
  imageBuffer?: Buffer | null;
  geolocation?: { latitude: number; longitude: number } | null;
}

/**
 * The Prisma client generated in some environments may lag behind schema.prisma.
 * These optional extensions let the PDF read newer fields (eppItems,
 * legalRepresentative, coordinates) without breaking type-checking.
 */
type OrganizationWithExtras = Organization & {
  legalRepresentative?: string | null;
};

type SafetyReportWithExtras = SafetyReport & {
  eppItems?: string[] | null;
  latitude?: number | null;
  longitude?: number | null;
  geoLat?: number | null;
  geoLng?: number | null;
  geolocation?: { latitude?: number | null; longitude?: number | null } | null;
};

const REPORT_TYPE_LABELS: Record<string, string> = {
  UNSAFE_CONDITION: 'Condición Insegura',
  UNSAFE_ACT: 'Acto Inseguro',
  NEAR_MISS: 'Incidente / Casi Accidente',
  EPP_DELIVERY: 'Entrega de Equipos de Protección Personal (EPP)',
};

const RISK_LABELS: Record<
  SafetyRiskLevel,
  { label: string; bg: string; fg: string }
> = {
  LOW: { label: 'RIESGO BAJO', bg: '#DCFCE7', fg: '#166534' },
  MEDIUM: { label: 'RIESGO MEDIO', bg: '#FEF3C7', fg: '#92400E' },
  HIGH: { label: 'RIESGO ALTO', bg: '#FFEDD5', fg: '#9A3412' },
  CRITICAL: { label: 'RIESGO CRÍTICO', bg: '#FEE2E2', fg: '#991B1B' },
};

const HAZARD_LABELS: Record<HazardCategory, string> = {
  LOCATIVE: 'Locativo',
  MECHANICAL: 'Mecánico',
  ELECTRICAL: 'Eléctrico',
  HEIGHTS: 'Trabajo en Alturas',
  CHEMICAL: 'Químico',
  ERGONOMIC: 'Biomecánico / Ergonómico',
  BIOLOGICAL: 'Biológico',
  PUBLIC: 'Público / Tránsito',
  OTHER: 'Otro Peligro',
};

const CHANNEL_LABELS: Record<ReportSourceChannel, string> = {
  WHATSAPP_TEXT: 'WhatsApp (Texto)',
  WHATSAPP_AUDIO: 'WhatsApp (Nota de voz)',
  WHATSAPP_IMAGE: 'WhatsApp (Fotografía)',
  WEB_SIMULATOR: 'Simulador Web SST',
};

const MANAGEMENT_LABELS: Record<ReportManagementStatus, string> = {
  OPEN: 'Abierto',
  IN_PROGRESS: 'En gestión',
  CLOSED: 'Cerrado',
};

const RISK_CLASS_LABELS: Record<ArlRiskLevel, string> = {
  I: 'Clase I (Riesgo mínimo)',
  II: 'Clase II (Riesgo bajo)',
  III: 'Clase III (Riesgo medio)',
  IV: 'Clase IV (Riesgo alto)',
  V: 'Clase V (Riesgo máximo)',
};

const EPP_STATUS_LABELS: Record<EppComplianceStatus, string> = {
  UP_TO_DATE: 'Al día',
  PENDING: 'Pendiente de entrega',
  EXPIRED: 'Vencido',
};

const MARGIN_LEFT = 45;
const MARGIN_RIGHT = 45;
const CONTENT_WIDTH = 612 - MARGIN_LEFT - MARGIN_RIGHT; // Letter 612pt

@Injectable()
export class PdfService {
  private readonly logger = new Logger(PdfService.name);

  constructor(private readonly storageService: StorageService) {}

  async generateSafetyReportPdf(payload: PdfGenerationPayload): Promise<Buffer> {
    let logoBuffer: Buffer | null = null;
    if (payload.organization.logoKey) {
      try {
        logoBuffer = await this.storageService.getBuffer(
          payload.organization.logoKey,
        );
      } catch (error) {
        this.logger.warn(
          `No se pudo cargar el logo ${payload.organization.logoKey}: ${String(error)}`,
        );
      }
    }

    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'LETTER',
        bufferPages: true,
        margins: {
          top: 42,
          bottom: 58,
          left: MARGIN_LEFT,
          right: MARGIN_RIGHT,
        },
        info: {
          Title: `Acta SST ${payload.report.reportCode}`,
          Author: payload.organization.name,
          Subject:
            'Acta de reporte SG-SST - Condición / Acto Inseguro / Incidente (Resolución 0312 de 2019)',
          Keywords: `SG-SST, Resolución 0312, GTC-45, ${payload.report.reportCode}`,
        },
      });

      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', (err) => reject(err));

      this.renderDocument(doc, payload, logoBuffer);
      doc.end();
    });
  }

  private renderDocument(
    doc: PDFKit.PDFDocument,
    payload: PdfGenerationPayload,
    logoBuffer: Buffer | null,
  ): void {
    const report = payload.report as SafetyReportWithExtras;
    const organization = payload.organization as OrganizationWithExtras;
    const { worker, imageBuffer } = payload;
    const startX = MARGIN_LEFT;
    const pageWidth = CONTENT_WIDTH;
    let y = 40;

    // 0. Company strip state is rendered right after the main letterhead.
    const headerHeight = 94;
    doc
      .rect(startX, y, pageWidth, headerHeight)
      .lineWidth(1)
      .strokeColor('#CBD5E1')
      .fillAndStroke('#F8FAFC', '#CBD5E1');

    // Logo area with fallback placeholder
    if (logoBuffer) {
      try {
        doc.image(logoBuffer, startX + 9, y + 16, {
          fit: [62, 62],
          align: 'center',
          valign: 'center',
        });
      } catch {
        this.drawLogoPlaceholder(doc, startX + 10, y + 18, organization.name);
      }
    } else {
      this.drawLogoPlaceholder(doc, startX + 10, y + 18, organization.name);
    }

    const metaX = startX + pageWidth - 138;
    const metaW = 138;
    const titleX = startX + 82;
    const titleWidth = pageWidth - 82 - 146;

    // Center title block (Resolución 0312 / Decreto 1072 formal letterhead)
    doc
      .fillColor('#0F172A')
      .font('Helvetica-Bold')
      .fontSize(7.9)
      .text(
        'SISTEMA DE GESTIÓN DE SEGURIDAD Y SALUD EN EL TRABAJO',
        titleX,
        y + 10,
        { width: titleWidth, align: 'center', lineBreak: false },
      );
    doc
      .fontSize(7.9)
      .fillColor('#1E293B')
      .text(
        'ACTA OFICIAL DE REPORTE DE CONDICIÓN / ACTO INSEGURO',
        titleX,
        y + 23,
        { width: titleWidth, align: 'center', lineBreak: false },
      );
    doc
      .fontSize(8)
      .fillColor('#0F172A')
      .text(this.truncate(organization.name, 62), titleX, y + 38, {
        width: titleWidth,
        align: 'center',
        lineBreak: false,
      });
    doc
      .font('Helvetica')
      .fontSize(7.3)
      .fillColor('#475569')
      .text(
        `NIT: ${organization.nit}  |  ARL: ${organization.arlName || 'No registrada'}  |  ${this.riskClassLabel(organization.riskLevel)}`,
        titleX,
        y + 52,
        { width: titleWidth, align: 'center', lineBreak: false },
      );
    doc
      .fontSize(7)
      .fillColor('#64748B')
      .text(
        'Resolución 0312 de 2019 · Decreto 1072 de 2015 · Matriz de peligros GTC-45',
        titleX,
        y + 66,
        { width: titleWidth, align: 'center', lineBreak: false },
      );
    doc
      .fontSize(7)
      .fillColor('#64748B')
      .text(
        this.truncate(
          [
            organization.economicActivity,
            [organization.address, organization.city]
              .filter(Boolean)
              .join(', '),
          ]
            .filter(Boolean)
            .join(' · ') || 'Empresa afiliada al SG-SST',
          84,
        ),
        titleX,
        y + 78,
        { width: titleWidth, align: 'center', lineBreak: false },
      );

    // Right metadata cell
    doc
      .moveTo(metaX, y)
      .lineTo(metaX, y + headerHeight)
      .strokeColor('#CBD5E1')
      .stroke();
    doc
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .fillColor('#334155')
      .text(`CÓDIGO: ${this.truncate(report.reportCode, 24)}`, metaX + 8, y + 9, {
        width: metaW - 14,
        lineBreak: false,
      });
    doc
      .font('Helvetica')
      .fontSize(7)
      .fillColor('#475569')
      .text('Res. 0312 / Decreto 1072', metaX + 8, y + 23, {
        width: metaW - 14,
        lineBreak: false,
      })
      .text(
        `Fecha: ${this.formatBogotaDate(report.reportedAt)}`,
        metaX + 8,
        y + 36,
        { width: metaW - 14, lineBreak: false },
      )
      .text(
        `Radicado: ${this.channelLabel(report.sourceChannel)}`,
        metaX + 8,
        y + 50,
        { width: metaW - 14, lineBreak: false },
      );

    const isSigned = report.signatureStatus === OtpSignatureStatus.SIGNED_OTP;
    doc
      .roundedRect(metaX + 8, y + 66, metaW - 16, 18, 3)
      .fill(isSigned ? '#DCFCE7' : '#FEF3C7');
    doc
      .font('Helvetica-Bold')
      .fontSize(6.8)
      .fillColor(isSigned ? '#166534' : '#92400E')
      .text(
        isSigned ? 'FIRMA OTP VERIFICADA' : 'FIRMA OTP PENDIENTE',
        metaX + 8,
        y + 72,
        { width: metaW - 16, align: 'center', lineBreak: false },
      );

    y += headerHeight + 8;

    // 0.1 Company information strip
    this.drawCompanyStrip(doc, startX, y, pageWidth, organization, report);
    y += 44 + 12;

    // 1. Title & Risk Badge Row
    const riskStyle = RISK_LABELS[report.riskLevel];
    doc
      .font('Helvetica-Bold')
      .fontSize(12.5)
      .fillColor('#0F172A')
      .text(this.truncate(report.title, 150), startX, y, {
        width: pageWidth - 130,
      });
    const titleBottom = doc.y;

    const badgeX = startX + pageWidth - 115;
    doc.roundedRect(badgeX, y - 2, 115, 22, 4).fill(riskStyle.bg);
    doc
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .fillColor(riskStyle.fg)
      .text(riskStyle.label, badgeX, y + 5, {
        width: 115,
        align: 'center',
        lineBreak: false,
      });

    y = Math.max(titleBottom + 10, y + 28);

    // 2. Summary Key-Value Grid
    y = this.ensurePageSpace(doc, y, 92);
    y = this.drawSectionHeader(
      doc,
      startX,
      y,
      pageWidth,
      '1. DATOS DEL REPORTE Y TRABAJADOR REPORTANTE',
    );
    const colWidth = pageWidth / 2 - 8;
    const geolocation = this.extractGeolocation(report, payload);

    const leftDetails: Array<[string, string]> = [
      ['Trabajador:', worker.fullName],
      ['Cédula / Documento:', worker.documentNumber],
      [
        'Cargo / Área:',
        `${worker.jobTitle}${worker.area ? ` — ${worker.area}` : ''}`,
      ],
      ['WhatsApp remitente:', `+${worker.phoneNumber}`],
      ['Estado EPP:', EPP_STATUS_LABELS[worker.eppStatus]],
    ];
    const rightDetails: Array<[string, string]> = [
      ['Tipo de evento:', this.reportTypeLabel(report.reportType)],
      ['Categoría peligro GTC-45:', HAZARD_LABELS[report.hazardCategory]],
      ['Nivel de riesgo:', riskStyle.label],
      ['Ubicación / Frente:', report.location || 'No especificada'],
      geolocation
        ? [
            'Geolocalización:',
            `${geolocation.latitude.toFixed(6)}, ${geolocation.longitude.toFixed(6)}`,
          ]
        : [
            'Geolocalización:',
            'No registrada (se usa ubicación textual del reporte)',
          ],
      [
        'Canal / Estado gestión:',
        `${this.channelLabel(report.sourceChannel)} · ${MANAGEMENT_LABELS[report.managementStatus]}`,
      ],
    ];

    const gridStartY = y;
    const leftX = startX + 4;
    const rightX = startX + pageWidth / 2 + 6;
    let leftY = gridStartY;
    for (const [label, value] of leftDetails) {
      doc
        .font('Helvetica-Bold')
        .fontSize(8.3)
        .fillColor('#334155')
        .text(label, leftX, leftY, { continued: true, width: colWidth });
      doc
        .font('Helvetica')
        .fillColor('#0F172A')
        .text(` ${this.truncate(value, 58)}`);
      leftY = doc.y + 3;
    }

    let rightY = gridStartY;
    for (const [label, value] of rightDetails) {
      doc
        .font('Helvetica-Bold')
        .fontSize(8.3)
        .fillColor('#334155')
        .text(label, rightX, rightY, {
          continued: true,
          width: colWidth,
        });
      doc
        .font('Helvetica')
        .fillColor('#0F172A')
        .text(` ${this.truncate(value, 58)}`);
      rightY = doc.y + 3;
    }

    y = Math.max(leftY, rightY) + 6;

    // 3. Formal Description
    y = this.ensurePageSpace(doc, y, 75);
    y = this.drawSectionHeader(
      doc,
      startX,
      y,
      pageWidth,
      '2. DESCRIPCIÓN TÉCNICA DEL HALLAZGO (SG-SST)',
    );
    doc
      .font('Helvetica')
      .fontSize(9.5)
      .fillColor('#1E293B')
      .text(
        report.formalDescription || 'Sin descripción técnica generada.',
        startX + 4,
        y,
        { width: pageWidth - 8, align: 'left' },
      );
    y = doc.y + 10;

    // 4. Original Worker Input / AI Transcription & Analysis
    const rawSources: string[] = [];
    if (report.rawMessage) {
      rawSources.push(`Mensaje original del trabajador: "${report.rawMessage}"`);
    }
    if (report.audioTranscript) {
      rawSources.push(
        `Transcripción de nota de voz (IA): "${report.audioTranscript}"`,
      );
    }
    if (report.imageAnalysis) {
      rawSources.push(
        `Análisis visual asistido por IA: ${report.imageAnalysis}`,
      );
    }

    if (rawSources.length > 0) {
      y = this.ensurePageSpace(doc, y, 85);
      y = this.drawSectionHeader(
        doc,
        startX,
        y,
        pageWidth,
        '3. EVIDENCIA ORIGINAL Y ANÁLISIS IA / TRANSCRIPCIÓN',
      );
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor('#334155')
        .text(rawSources.join('\n\n'), startX + 4, y, {
          width: pageWidth - 8,
        });
      if (report.aiConfidence !== null && report.aiConfidence !== undefined) {
        doc
          .font('Helvetica-Oblique')
          .fontSize(7.5)
          .fillColor('#64748B')
          .text(
            `Confianza de clasificación IA: ${(report.aiConfidence * 100).toFixed(0)}%`,
            startX + 4,
            doc.y + 4,
            { width: pageWidth - 8 },
          );
      }
      y = doc.y + 10;
    }

    // 5. Recommended Action
    y = this.ensurePageSpace(doc, y, 75);
    y = this.drawSectionHeader(
      doc,
      startX,
      y,
      pageWidth,
      '4. MEDIDA DE INTERVENCIÓN RECOMENDADA',
    );
    doc
      .font('Helvetica')
      .fontSize(9.5)
      .fillColor('#1E293B')
      .text(
        report.recommendedAction ||
          'Evaluar peligro en sitio e implementar control preventivo según matriz de riesgos.',
        startX + 4,
        y,
        { width: pageWidth - 8 },
      );
    y = doc.y + 12;

    // 6. EPP delivered (when EPP_DELIVERY report or eppItems present)
    let sectionNumber = 5;
    const eppItems = Array.isArray(report.eppItems)
      ? report.eppItems.filter((item) => Boolean(item && item.trim()))
      : [];
    const isEppDelivery = String(report.reportType) === 'EPP_DELIVERY';
    if (isEppDelivery || eppItems.length > 0) {
      y = this.ensurePageSpace(doc, y, 70);
      y = this.drawSectionHeader(
        doc,
        startX,
        y,
        pageWidth,
        `${sectionNumber}. EQUIPOS DE PROTECCIÓN PERSONAL (EPP) ENTREGADOS`,
      );
      const eppText =
        eppItems.length > 0
          ? eppItems.map((item) => `• ${item}`).join('\n')
          : 'Entrega de EPP registrada sin detalle individual de elementos.';
      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#1E293B')
        .text(eppText, startX + 4, y, { width: pageWidth - 8 });
      doc
        .font('Helvetica-Oblique')
        .fontSize(7.5)
        .fillColor('#64748B')
        .text(
          `Estado EPP del trabajador: ${EPP_STATUS_LABELS[worker.eppStatus]}${
            worker.eppLastDeliveredAt
              ? ` · Última entrega: ${this.formatBogotaDate(worker.eppLastDeliveredAt)}`
              : ''
          }`,
          startX + 4,
          doc.y + 4,
          { width: pageWidth - 8 },
        );
      y = doc.y + 12;
      sectionNumber += 1;
    }

    // 7. Photographic evidence (if imageBuffer exists)
    if (imageBuffer) {
      y = this.ensurePageSpace(doc, y, 230);
      y = this.drawSectionHeader(
        doc,
        startX,
        y,
        pageWidth,
        `${sectionNumber}. REGISTRO FOTOGRÁFICO ADJUNTO`,
      );
      try {
        doc
          .rect(startX + 4, y, pageWidth - 8, 175)
          .strokeColor('#CBD5E1')
          .lineWidth(0.75)
          .stroke();
        doc.image(imageBuffer, startX + 10, y + 6, {
          fit: [pageWidth - 20, 163],
          align: 'center',
          valign: 'center',
        });
        y += 186;
      } catch {
        doc
          .font('Helvetica-Oblique')
          .fontSize(8.5)
          .fillColor('#64748B')
          .text(
            'Archivo de imagen almacenado en repositorio (formato no compatible para incrustación directa).',
            startX + 4,
            y,
            { width: pageWidth - 8 },
          );
        y = doc.y + 10;
      }
      sectionNumber += 1;
    }

    // 8. SST Management, OTP seal & Sign-off
    y = this.ensurePageSpace(doc, y, 175);
    y = this.drawSectionHeader(
      doc,
      startX,
      y,
      pageWidth,
      `${sectionNumber}. SEGUIMIENTO, CIERRE Y VALIDACIÓN DEL RESPONSABLE SG-SST`,
    );

    doc
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .fillColor('#334155')
      .text('Notas de cierre / gestión: ', startX + 4, y, {
        continued: true,
        width: pageWidth - 8,
      });
    if (report.closureNotes) {
      doc
        .font('Helvetica')
        .fillColor('#0F172A')
        .text(report.closureNotes, { width: pageWidth - 8 });
    } else {
      doc
        .font('Helvetica-Oblique')
        .fillColor('#64748B')
        .text('Sin notas de cierre registradas.', { width: pageWidth - 8 });
    }
    y = doc.y + 10;

    // OTP legal seal
    y = this.ensurePageSpace(doc, y, 135);
    const sealHeight = 48;
    const sealBg = isSigned ? '#ECFDF5' : '#FFFBEB';
    const sealBorder = isSigned ? '#10B981' : '#F59E0B';
    const sealFg = isSigned ? '#065F46' : '#92400E';
    doc
      .roundedRect(startX + 4, y, pageWidth - 8, sealHeight, 5)
      .lineWidth(1)
      .fillAndStroke(sealBg, sealBorder);
    doc
      .font('Helvetica-Bold')
      .fontSize(8.3)
      .fillColor(sealFg)
      .text(
        isSigned
          ? 'SELLO DE FIRMA DIGITAL OTP — ACTA FIRMADA'
          : 'SELLO DE FIRMA DIGITAL OTP — PENDIENTE DE FIRMA',
        startX + 12,
        y + 8,
        { width: pageWidth - 24, lineBreak: false },
      );
    const signedAtLabel =
      report.signedAt !== null && report.signedAt !== undefined
        ? this.formatBogotaDateTime(report.signedAt)
        : 'fecha no registrada';
    const sealDetail = isSigned
      ? `Firmado digitalmente mediante código OTP de 6 dígitos por ${worker.fullName} (CC ${worker.documentNumber}) el ${signedAtLabel} (hora Colombia).`
      : 'Pendiente de validación del código OTP de 6 dígitos enviado por WhatsApp al trabajador. El acta se encuentra en estado PENDING_OTP.';
    doc
      .font('Helvetica')
      .fontSize(7.6)
      .fillColor(sealFg)
      .text(sealDetail, startX + 12, y + 21, {
        width: pageWidth - 24,
        height: 22,
        ellipsis: true,
      });
    y += sealHeight + 18;

    const sigY = y;
    const sigWidth = pageWidth / 2 - 20;
    doc
      .moveTo(startX + 10, sigY)
      .lineTo(startX + 10 + sigWidth, sigY)
      .strokeColor('#64748B')
      .stroke();
    doc
      .moveTo(startX + pageWidth / 2 + 10, sigY)
      .lineTo(startX + pageWidth / 2 + 10 + sigWidth, sigY)
      .stroke();

    const otpText = isSigned
      ? `Firmado OTP (${signedAtLabel})`
      : 'Pendiente firma OTP';
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#475569')
      .text(
        `Reportado vía WhatsApp por:\n${worker.fullName} (CC ${worker.documentNumber})\nEstado firma: ${otpText}`,
        startX + 10,
        sigY + 5,
        { width: sigWidth, align: 'center' },
      );
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#475569')
      .text(
        `Responsable / Consultor SG-SST\nFirma y Licencia SST\n${organization.name}`,
        startX + pageWidth / 2 + 10,
        sigY + 5,
        { width: sigWidth, align: 'center' },
      );

    // 9. Legal Traceability Footer on every page
    this.renderFooters(doc, report, startX, pageWidth);
  }

  private drawCompanyStrip(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    width: number,
    organization: OrganizationWithExtras,
    report: SafetyReportWithExtras,
  ): void {
    doc
      .rect(x, y, width, 44)
      .lineWidth(0.75)
      .fillAndStroke('#FFFFFF', '#E2E8F0');

    const half = width / 2;
    doc
      .moveTo(x + half, y)
      .lineTo(x + half, y + 44)
      .strokeColor('#E2E8F0')
      .stroke();

    const leftLines = [
      `NIT: ${organization.nit}`,
      `ARL: ${organization.arlName || 'No registrada'} · ${this.riskClassLabel(organization.riskLevel)}`,
      `Actividad económica: ${this.truncate(organization.economicActivity || 'No registrada', 66)}`,
    ];
    const rightLines = [
      `Sede: ${this.truncate(
        [organization.address, organization.city].filter(Boolean).join(', ') ||
          'No registrada',
        64,
      )}`,
      `Representante legal: ${this.truncate(organization.legalRepresentative || 'No registrado', 58)}`,
      `Registro: ${report.reportCode} · ${new Date(report.reportedAt).getFullYear()}`,
    ];

    doc.font('Helvetica').fontSize(7.2).fillColor('#334155');
    leftLines.forEach((line, index) => {
      doc.text(this.truncate(line, 92), x + 6, y + 7 + index * 11, {
        width: half - 12,
        lineBreak: false,
      });
    });
    rightLines.forEach((line, index) => {
      doc.text(this.truncate(line, 92), x + half + 6, y + 7 + index * 11, {
        width: half - 12,
        lineBreak: false,
      });
    });
  }

  private renderFooters(
    doc: PDFKit.PDFDocument,
    report: SafetyReportWithExtras,
    startX: number,
    pageWidth: number,
  ): void {
    const range = doc.bufferedPageRange();
    const hash = report.evidenceHash || 'Pendiente de cálculo';
    const messageId = report.whatsappMessageId || 'Simulación Web';
    const generatedAt = this.formatBogotaDateTime(new Date());

    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      const previousBottomMargin = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;

      const footerLineY = doc.page.height - 48;
      doc
        .moveTo(startX, footerLineY)
        .lineTo(startX + pageWidth, footerLineY)
        .strokeColor('#CBD5E1')
        .lineWidth(0.6)
        .stroke();

      doc
        .font('Helvetica')
        .fontSize(6.4)
        .fillColor('#475569')
        .text(
          `Hash SHA-256 de trazabilidad: ${this.truncate(hash, 90)}`,
          startX,
          footerLineY + 4,
          { width: pageWidth, align: 'center', lineBreak: false },
        );
      doc
        .fontSize(6.2)
        .fillColor('#64748B')
        .text(
          `ID Mensaje: ${this.truncate(messageId, 44)} | Generado: ${generatedAt} (hora Colombia) | Página ${i - range.start + 1} de ${range.count}`,
          startX,
          footerLineY + 14,
          { width: pageWidth, align: 'center', lineBreak: false },
        );

      doc.page.margins.bottom = previousBottomMargin;
    }
  }

  private drawLogoPlaceholder(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    orgName: string,
  ): void {
    const initials = orgName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('');
    doc.roundedRect(x, y, 58, 58, 6).fill('#0F172A');
    doc
      .font('Helvetica-Bold')
      .fontSize(16)
      .fillColor('#FFFFFF')
      .text(initials || 'SST', x, y + 20, {
        width: 58,
        align: 'center',
        lineBreak: false,
      });
  }

  private drawSectionHeader(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    width: number,
    title: string,
  ): number {
    doc.rect(x, y, width, 18).fill('#E2E8F0');
    doc
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .fillColor('#0F172A')
      .text(title, x + 6, y + 5, {
        width: width - 12,
        lineBreak: false,
      });
    return y + 24;
  }

  private ensurePageSpace(
    doc: PDFKit.PDFDocument,
    currentY: number,
    requiredHeight: number,
  ): number {
    if (currentY + requiredHeight > doc.page.height - 64) {
      doc.addPage();
      return 42;
    }
    return currentY;
  }

  private extractGeolocation(
    report: SafetyReportWithExtras,
    payload: PdfGenerationPayload,
  ): { latitude: number; longitude: number } | null {
    if (
      payload.geolocation &&
      Number.isFinite(payload.geolocation.latitude) &&
      Number.isFinite(payload.geolocation.longitude)
    ) {
      return payload.geolocation;
    }
    const nested = report.geolocation;
    if (
      nested &&
      typeof nested.latitude === 'number' &&
      Number.isFinite(nested.latitude) &&
      typeof nested.longitude === 'number' &&
      Number.isFinite(nested.longitude)
    ) {
      return { latitude: nested.latitude, longitude: nested.longitude };
    }
    const lat = report.latitude ?? report.geoLat ?? null;
    const lng = report.longitude ?? report.geoLng ?? null;
    if (
      typeof lat === 'number' &&
      Number.isFinite(lat) &&
      typeof lng === 'number' &&
      Number.isFinite(lng)
    ) {
      return { latitude: lat, longitude: lng };
    }
    return null;
  }

  private reportTypeLabel(type: SafetyReportType | string): string {
    return REPORT_TYPE_LABELS[String(type)] ?? String(type);
  }

  private channelLabel(channel: ReportSourceChannel): string {
    return CHANNEL_LABELS[channel] ?? String(channel);
  }

  private riskClassLabel(level: ArlRiskLevel): string {
    return RISK_CLASS_LABELS[level] ?? String(level);
  }

  private truncate(value: string, maxLength: number): string {
    const normalized = value.replace(/\s+/g, ' ').trim();
    if (normalized.length <= maxLength) {
      return normalized;
    }
    return `${normalized.slice(0, Math.max(0, maxLength - 3)).trimEnd()}...`;
  }

  private formatBogotaDate(date: Date): string {
    return new Intl.DateTimeFormat('es-CO', {
      timeZone: 'America/Bogota',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(date);
  }

  private formatBogotaDateTime(date: Date): string {
    return new Intl.DateTimeFormat('es-CO', {
      timeZone: 'America/Bogota',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).format(date);
  }
}
