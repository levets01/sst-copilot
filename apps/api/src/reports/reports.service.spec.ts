import { BadRequestException } from '@nestjs/common';
import {
  EppComplianceStatus,
  HazardCategory,
  OtpSignatureStatus,
  ReportManagementStatus,
  ReportProcessingStatus,
  ReportSourceChannel,
  SafetyReportType,
  SafetyRiskLevel,
} from '@prisma/client';
import JSZip from 'jszip';
import { ReportsService } from './reports.service';

function makeReport(overrides: Record<string, unknown> = {}) {
  const now = new Date('2026-02-10T15:00:00.000Z');
  return {
    id: 'rep-1',
    organizationId: 'org-1',
    workerId: 'worker-1',
    reportCode: 'RCI-2026-0001',
    whatsappMessageId: 'wamid.1',
    sourceChannel: ReportSourceChannel.WHATSAPP_TEXT,
    processingStatus: ReportProcessingStatus.COMPLETED,
    processingError: null,
    managementStatus: ReportManagementStatus.OPEN,
    reportType: SafetyReportType.UNSAFE_CONDITION,
    title: 'Hallazgo de prueba',
    rawMessage: 'texto',
    audioTranscript: null,
    imageAnalysis: null,
    formalDescription: 'Descripción formal',
    location: 'Taller',
    riskLevel: SafetyRiskLevel.HIGH,
    hazardCategory: HazardCategory.ELECTRICAL,
    recommendedAction: 'Acción recomendada',
    aiConfidence: 0.9,
    mediaKey: null,
    mediaMimeType: null,
    pdfKey: 'reports/org-1/rep-1/RCI-2026-0001.pdf',
    evidenceHash: 'a'.repeat(64),
    signatureStatus: OtpSignatureStatus.PENDING_OTP,
    otpCode: '123456',
    signedAt: null,
    closureNotes: null,
    closedAt: null,
    reportedAt: now,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeWorker(overrides: Record<string, unknown> = {}) {
  const now = new Date('2026-01-01T00:00:00.000Z');
  return {
    id: 'worker-1',
    organizationId: 'org-1',
    fullName: 'Carlos Andrés Martínez',
    documentNumber: '1014258963',
    phoneNumber: '573001112233',
    jobTitle: 'Soldador',
    area: 'Taller',
    eppStatus: EppComplianceStatus.UP_TO_DATE,
    eppLastDeliveredAt: now,
    eppNotes: null,
    lastWhatsappReminderAt: null,
    isActive: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeOrganization() {
  const now = new Date('2026-01-01T00:00:00.000Z');
  return {
    id: 'org-1',
    name: 'Metalmecánica Los Andes S.A.S.',
    nit: '900.456.789-1',
    economicActivity: 'Fabricación de estructuras metálicas',
    arlName: 'ARL Sura',
    riskLevel: 'IV',
    legalRepresentative: null,
    whatsappBotNumber: null,
    address: 'Zona Industrial',
    city: 'Soacha',
    logoKey: null,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };
}

function buildService() {
  const prisma = {
    organization: { findUnique: jest.fn() },
    safetyReport: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    worker: { findMany: jest.fn() },
  };
  const storage = { getBuffer: jest.fn(), saveBuffer: jest.fn() };
  const pdfService = { generateSafetyReportPdf: jest.fn() };
  const queue = { add: jest.fn() };

  const service = new ReportsService(
    prisma as never,
    storage as never,
    pdfService as never,
    queue as never,
  );
  return { service, prisma, storage, pdfService, queue };
}

describe('ReportsService', () => {
  describe('exportAuditZip date validation', () => {
    it.each([
      ['2026-1-1', undefined],
      ['2026-02-31', undefined],
      [undefined, '2026/02/10'],
      ['2026-02-11', '2026-02-10'],
    ])(
      'rejects invalid range startDate=%p endDate=%p',
      async (startDate, endDate) => {
        const { service } = buildService();
        await expect(
          service.exportAuditZip('org-1', startDate, endDate),
        ).rejects.toBeInstanceOf(BadRequestException);
      },
    );
  });

  describe('exportAuditZip package structure', () => {
    it('organizes PDFs, evidence and CSVs in the expected folders', async () => {
      const { service, prisma, storage } = buildService();
      const worker = makeWorker();
      const reports = [
        makeReport({
          id: 'rep-epp',
          reportCode: 'EPP-2026-0001',
          reportType: 'EPP_DELIVERY' as SafetyReportType,
          pdfKey: 'pdf/epp.pdf',
          worker,
        }),
        makeReport({
          id: 'rep-cond',
          reportCode: 'RCI-2026-0001',
          mediaKey: 'reports/org-1/rep-cond/evidence.jpg',
          mediaMimeType: 'image/jpeg',
          pdfKey: 'pdf/cond.pdf',
          worker,
        }),
        makeReport({
          id: 'rep-act',
          reportCode: 'RCI-2026-0002',
          reportType: SafetyReportType.UNSAFE_ACT,
          pdfKey: 'pdf/act.pdf',
          worker,
        }),
        makeReport({
          id: 'rep-near',
          reportCode: 'RCI-2026-0003',
          reportType: SafetyReportType.NEAR_MISS,
          pdfKey: 'pdf/near.pdf',
          worker,
        }),
      ];

      prisma.organization.findUnique.mockResolvedValue(makeOrganization());
      prisma.safetyReport.findMany.mockResolvedValue(reports);
      prisma.worker.findMany.mockResolvedValue([worker]);
      storage.getBuffer.mockImplementation(async (key: string) =>
        Buffer.from(`content:${key}`),
      );
      storage.saveBuffer.mockResolvedValue(undefined);
      prisma.safetyReport.update.mockResolvedValue(undefined);

      const { buffer, filename } = await service.exportAuditZip('org-1');
      expect(filename).toMatch(/^Auditoria_SGSST_900456789-1_\d{4}-\d{2}-\d{2}\.zip$/);

      const zip = await JSZip.loadAsync(buffer);
      const files = Object.keys(zip.files);
      expect(files).toEqual(
        expect.arrayContaining([
          '01_Entregas_EPP/EPP-2026-0001.pdf',
          '02_Condiciones_Inseguras/RCI-2026-0001.pdf',
          '03_Inspecciones/RCI-2026-0002.pdf',
          '03_Inspecciones/RCI-2026-0003.pdf',
          '04_Evidencias_Multimedia/RCI-2026-0001_evidencia.jpg',
          'Resumen_Auditoria_SGSST.csv',
          'Matriz_Trabajadores_EPP.csv',
        ]),
      );

      const summary = await zip
        .file('Resumen_Auditoria_SGSST.csv')!
        .async('string');
      expect(summary).toContain('Hash_SHA256');
      expect(summary).toContain('a'.repeat(64));
      expect(summary).toContain('EPP_DELIVERY');

      const matrix = await zip
        .file('Matriz_Trabajadores_EPP.csv')!
        .async('string');
      expect(matrix).toContain('Estado_EPP');
      expect(matrix).toContain('Carlos Andrés Martínez');
    });
  });

  describe('verifyOtp', () => {
    it('rejects an OTP while the report is still processing', async () => {
      const { service, prisma } = buildService();
      prisma.safetyReport.findFirst.mockResolvedValue(
        makeReport({
          processingStatus: ReportProcessingStatus.PROCESSING,
          otpCode: null,
        }),
      );

      await expect(
        service.verifyOtp('org-1', 'rep-1', '123456'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a mismatching OTP', async () => {
      const { service, prisma } = buildService();
      prisma.safetyReport.findFirst.mockResolvedValue(makeReport());

      await expect(
        service.verifyOtp('org-1', 'rep-1', '654321'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('signs the report, stamps signedAt and regenerates the PDF', async () => {
      const { service, prisma, storage, pdfService } = buildService();
      const existing = makeReport();
      const signed = {
        ...existing,
        signatureStatus: OtpSignatureStatus.SIGNED_OTP,
        signedAt: new Date('2026-02-11T10:00:00.000Z'),
      };
      const worker = makeWorker();
      const organization = makeOrganization();
      const withRelations = { ...signed, worker, organization };

      prisma.safetyReport.findFirst
        .mockResolvedValueOnce({ ...existing, worker, organization })
        .mockResolvedValueOnce(withRelations);
      prisma.safetyReport.update.mockResolvedValue(withRelations);
      storage.getBuffer.mockResolvedValue(Buffer.from('img'));
      storage.saveBuffer.mockResolvedValue(undefined);
      pdfService.generateSafetyReportPdf.mockResolvedValue(
        Buffer.from('%PDF-signed'),
      );

      const result = await service.verifyOtp('org-1', 'rep-1', '123456');

      expect(prisma.safetyReport.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'rep-1' },
          data: expect.objectContaining({
            signatureStatus: OtpSignatureStatus.SIGNED_OTP,
            signedAt: expect.any(Date),
          }),
        }),
      );
      expect(pdfService.generateSafetyReportPdf).toHaveBeenCalled();
      expect(storage.saveBuffer).toHaveBeenCalledWith(
        'reports/org-1/rep-1/RCI-2026-0001.pdf',
        Buffer.from('%PDF-signed'),
        'application/pdf',
      );
      expect(result.signatureStatus).toBe(OtpSignatureStatus.SIGNED_OTP);
    });
  });
});
