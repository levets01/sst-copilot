import {
  ArlRiskLevel,
  EppComplianceStatus,
  HazardCategory,
  OtpSignatureStatus,
  ReportManagementStatus,
  ReportProcessingStatus,
  ReportSourceChannel,
  SafetyReportType,
  SafetyRiskLevel,
} from '@prisma/client';
import { StorageService } from '../common/storage/storage.service';
import { PdfService } from './pdf.service';

describe('PdfService', () => {
  it('generates a valid PDF buffer for a safety report', async () => {
    const storageMock = {
      getBuffer: jest.fn(),
    } as unknown as StorageService;

    const service = new PdfService(storageMock);

    const buffer = await service.generateSafetyReportPdf({
      organization: {
        id: 'org-1',
        name: 'Metalmecánica Los Andes S.A.S.',
        nit: '900456789-1',
        economicActivity: 'Fabricación de estructuras metálicas',
        arlName: 'ARL Sura',
        riskLevel: ArlRiskLevel.IV,
        address: 'Zona Industrial Cazucá',
        city: 'Soacha',
        legalRepresentative: null,
        whatsappBotNumber: null,
        logoKey: null,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      worker: {
        id: 'worker-1',
        organizationId: 'org-1',
        fullName: 'Carlos Andrés Martínez',
        documentNumber: '1014258963',
        phoneNumber: '573001112233',
        jobTitle: 'Soldador TIG/MIG',
        area: 'Taller de Soldadura',
        eppStatus: EppComplianceStatus.UP_TO_DATE,
        eppLastDeliveredAt: new Date(),
        eppNotes: null,
        lastWhatsappReminderAt: null,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      report: {
        id: 'rep-1',
        organizationId: 'org-1',
        workerId: 'worker-1',
        reportCode: 'RCI-2026-0001',
        whatsappMessageId: 'wamid.12345',
        sourceChannel: ReportSourceChannel.WHATSAPP_TEXT,
        processingStatus: ReportProcessingStatus.COMPLETED,
        processingError: null,
        managementStatus: ReportManagementStatus.OPEN,
        reportType: SafetyReportType.UNSAFE_CONDITION,
        title: 'Cable eléctrico pelado junto a zona húmeda en taller',
        rawMessage: 'Hay un cable pelado cerca al charco del taller de soldadura',
        audioTranscript: null,
        imageAnalysis: null,
        formalDescription:
          'Se evidencia conductor eléctrico con aislamiento deteriorado en proximidad a superficie húmeda en el taller de soldadura.',
        location: 'Taller de Soldadura',
        riskLevel: SafetyRiskLevel.HIGH,
        hazardCategory: HazardCategory.ELECTRICAL,
        recommendedAction:
          'Desenergizar circuito de inmediato, reemplazar cableado afectado e instalar canaleta aislante.',
        eppItems: [],
        aiConfidence: 0.94,
        mediaKey: null,
        mediaMimeType: null,
        pdfKey: null,
        evidenceHash: 'abc123def456',
        signatureStatus: OtpSignatureStatus.SIGNED_OTP,
        otpCode: '482910',
        signedAt: new Date(),
        closureNotes: null,
        closedAt: null,
        reportedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    });

    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    expect(buffer.length).toBeGreaterThan(1500);
  });
});
