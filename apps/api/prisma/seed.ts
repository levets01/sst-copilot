import {
  ArlRiskLevel,
  EppComplianceStatus,
  HazardCategory,
  OrganizationMemberRole,
  OtpSignatureStatus,
  PrismaClient,
  ReportManagementStatus,
  ReportProcessingStatus,
  ReportSourceChannel,
  SafetyReportType,
  SafetyRiskLevel,
  UserRole,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const now = new Date();
const daysAgo = (days: number) =>
  new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
const currentYear = now.getFullYear();
const reportCode = (sequence: number) =>
  `RCI-${currentYear}-${String(sequence).padStart(4, '0')}`;

async function main(): Promise<void> {
  const passwordHash = await bcrypt.hash('SstAdmin2026*', 12);

  const consultant = await prisma.user.upsert({
    where: { email: 'consultor@sgsst.co' },
    update: {
      passwordHash,
      fullName: 'Laura Gómez (Consultora SST)',
      role: UserRole.CONSULTANT,
      isActive: true,
    },
    create: {
      email: 'consultor@sgsst.co',
      passwordHash,
      fullName: 'Laura Gómez (Consultora SST)',
      role: UserRole.CONSULTANT,
    },
  });

  const metalOrg = await prisma.organization.upsert({
    where: { nit: '900456789-1' },
    update: {
      name: 'Metalmecánica Caribe S.A.S.',
      economicActivity:
        'Fabricación de estructuras metálicas, soldadura y mantenimiento industrial',
      arlName: 'ARL Sura',
      riskLevel: ArlRiskLevel.IV,
      address: 'Vía 40 # 68-120, Zona Industrial',
      city: 'Barranquilla, Atlántico',
    },
    create: {
      name: 'Metalmecánica Caribe S.A.S.',
      nit: '900456789-1',
      economicActivity:
        'Fabricación de estructuras metálicas, soldadura y mantenimiento industrial',
      arlName: 'ARL Sura',
      riskLevel: ArlRiskLevel.IV,
      address: 'Vía 40 # 68-120, Zona Industrial',
      city: 'Barranquilla, Atlántico',
    },
  });

  const buildOrg = await prisma.organization.upsert({
    where: { nit: '901234567-8' },
    update: {
      name: 'Constructora Caribe Verde S.A.S.',
      economicActivity:
        'Construcción de edificaciones residenciales y obras civiles',
      arlName: 'ARL Positiva',
      riskLevel: ArlRiskLevel.V,
      address: 'Carrera 53 # 79-45, Barrio Alto Prado',
      city: 'Barranquilla, Atlántico',
    },
    create: {
      name: 'Constructora Caribe Verde S.A.S.',
      nit: '901234567-8',
      economicActivity:
        'Construcción de edificaciones residenciales y obras civiles',
      arlName: 'ARL Positiva',
      riskLevel: ArlRiskLevel.V,
      address: 'Carrera 53 # 79-45, Barrio Alto Prado',
      city: 'Barranquilla, Atlántico',
    },
  });

  for (const org of [metalOrg, buildOrg]) {
    await prisma.userOrganization.upsert({
      where: {
        userId_organizationId: {
          userId: consultant.id,
          organizationId: org.id,
        },
      },
      update: { role: OrganizationMemberRole.OWNER },
      create: {
        userId: consultant.id,
        organizationId: org.id,
        role: OrganizationMemberRole.OWNER,
      },
    });
  }

  const workersData = [
    {
      organizationId: metalOrg.id,
      fullName: 'Carlos Andrés Martínez',
      documentNumber: '1014258963',
      phoneNumber: '573001112233',
      jobTitle: 'Soldador TIG/MIG',
      area: 'Taller de Soldadura',
      eppStatus: EppComplianceStatus.UP_TO_DATE,
      eppLastDeliveredAt: daysAgo(18),
      eppNotes:
        'Careta fotosensible, guantes de carnaza, peto y botas dieléctricas',
      lastWhatsappReminderAt: daysAgo(5),
      isActive: true,
    },
    {
      organizationId: metalOrg.id,
      fullName: 'Diana Marcela Rojas',
      documentNumber: '1022369852',
      phoneNumber: '573004445566',
      jobTitle: 'Auxiliar SST',
      area: 'Planta Principal',
      eppStatus: EppComplianceStatus.PENDING,
      eppLastDeliveredAt: null,
      eppNotes:
        'Pendiente entrega de protección auditiva tipo copa y gafas antiproyección',
      lastWhatsappReminderAt: daysAgo(2),
      isActive: true,
    },
    {
      organizationId: metalOrg.id,
      fullName: 'Mateo Valencia Ospina',
      documentNumber: '1030554120',
      phoneNumber: '573158889900',
      jobTitle: 'Operario de Pulidora',
      area: 'Área de Acabados',
      eppStatus: EppComplianceStatus.EXPIRED,
      eppLastDeliveredAt: daysAgo(190),
      eppNotes:
        'Dotación semestral vencida — requiere reposición inmediata de careta y guantes',
      lastWhatsappReminderAt: daysAgo(1),
      isActive: true,
    },
    {
      organizationId: metalOrg.id,
      fullName: 'Luis Fernando Barrios',
      documentNumber: '1045678901',
      phoneNumber: '573005556677',
      jobTitle: 'Operador de Puente Grúa',
      area: 'Línea de Producción',
      eppStatus: EppComplianceStatus.UP_TO_DATE,
      eppLastDeliveredAt: daysAgo(8),
      eppNotes: 'Casco tipo II, arnés de sujeción, guantes anticorte y botas de seguridad',
      lastWhatsappReminderAt: null,
      isActive: true,
    },
    {
      organizationId: buildOrg.id,
      fullName: 'Jhonathan Pérez Ramírez',
      documentNumber: '1036985214',
      phoneNumber: '573117778899',
      jobTitle: 'Maestro de Obra',
      area: 'Frente Torre B - Piso 4',
      eppStatus: EppComplianceStatus.UP_TO_DATE,
      eppLastDeliveredAt: daysAgo(10),
      eppNotes:
        'Casco tipo II con barbuquejo, arnés multipropósito y eslinga doble',
      lastWhatsappReminderAt: daysAgo(4),
      isActive: true,
    },
    {
      organizationId: buildOrg.id,
      fullName: 'Yuliana Andrea Cárdenas',
      documentNumber: '1044852317',
      phoneNumber: '573006667788',
      jobTitle: 'Oficial de Trabajo en Alturas',
      area: 'Frente Torre A - Cubierta',
      eppStatus: EppComplianceStatus.EXPIRED,
      eppLastDeliveredAt: daysAgo(175),
      eppNotes:
        'Arnés multipropósito vencido por revisión periódica; requiere certificación',
      lastWhatsappReminderAt: daysAgo(3),
      isActive: true,
    },
    {
      organizationId: buildOrg.id,
      fullName: 'Óscar Emilio De la Hoz',
      documentNumber: '1055874123',
      phoneNumber: '573011223344',
      jobTitle: 'Ayudante de Obra Civil',
      area: 'Frente Torre A - Piso 2',
      eppStatus: EppComplianceStatus.PENDING,
      eppLastDeliveredAt: null,
      eppNotes: 'Pendiente asignación de botas de puntera de acero y chaleco reflectivo',
      lastWhatsappReminderAt: daysAgo(6),
      isActive: true,
    },
    {
      organizationId: buildOrg.id,
      fullName: 'Paola Andrea Muñoz',
      documentNumber: '1066874521',
      phoneNumber: '573012334455',
      jobTitle: 'Supervisora HSE',
      area: 'Oficina de Obra',
      eppStatus: EppComplianceStatus.UP_TO_DATE,
      eppLastDeliveredAt: daysAgo(14),
      eppNotes: 'Casco, gafas de seguridad, chaleco reflectivo y botas dieléctricas',
      lastWhatsappReminderAt: null,
      isActive: true,
    },
  ];

  const workersByPhone = new Map<string, { id: string }>();

  for (const worker of workersData) {
    const saved = await prisma.worker.upsert({
      where: { phoneNumber: worker.phoneNumber },
      update: {
        organizationId: worker.organizationId,
        fullName: worker.fullName,
        documentNumber: worker.documentNumber,
        jobTitle: worker.jobTitle,
        area: worker.area,
        eppStatus: worker.eppStatus,
        eppLastDeliveredAt: worker.eppLastDeliveredAt,
        eppNotes: worker.eppNotes,
      },
      create: worker,
    });
    workersByPhone.set(saved.phoneNumber, saved);
  }

  const requireWorker = (phoneNumber: string) => {
    const worker = workersByPhone.get(phoneNumber);
    if (!worker) {
      throw new Error(`Trabajador de seed no encontrado: ${phoneNumber}`);
    }
    return worker;
  };

  const reportsData = [
    {
      organizationId: metalOrg.id,
      workerId: requireWorker('573158889900').id,
      reportCode: reportCode(1),
      whatsappMessageId: 'wamid.demo.metal.0001',
      sourceChannel: ReportSourceChannel.WHATSAPP_IMAGE,
      processingStatus: ReportProcessingStatus.COMPLETED,
      managementStatus: ReportManagementStatus.IN_PROGRESS,
      reportType: SafetyReportType.UNSAFE_CONDITION,
      title: 'Piso resbaloso con derrame de aceite en área de acabados',
      rawMessage:
        'Se encontró aceite derramado en la zona de pulidoras y no hay señalización preventiva.',
      imageAnalysis:
        'Evidencia fotográfica muestra charco de aceite junto a la pulidora y ausencia de conos de señalización.',
      formalDescription:
        'Se evidencia derrame de aceite industrial en el piso del área de acabados, generando riesgo de resbalón para los operarios que manipulan piezas metálicas.',
      location: 'Área de Acabados - Línea 2',
      riskLevel: SafetyRiskLevel.HIGH,
      hazardCategory: HazardCategory.LOCATIVE,
      recommendedAction:
        'Delimitar y señalizar la zona, contener el derrame con material absorbente y revisar mantenimiento de la pulidora.',
      aiConfidence: 0.92,
      evidenceHash:
        'b3d1f5a7c9e24f6081a2b3c4d5e6f7089a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d',
      signatureStatus: OtpSignatureStatus.PENDING_OTP,
      otpCode: '482913',
      signedAt: null,
      closureNotes: null,
      closedAt: null,
      reportedAt: daysAgo(2),
    },
    {
      organizationId: metalOrg.id,
      workerId: requireWorker('573001112233').id,
      reportCode: reportCode(2),
      whatsappMessageId: 'wamid.demo.metal.0002',
      sourceChannel: ReportSourceChannel.WHATSAPP_TEXT,
      processingStatus: ReportProcessingStatus.COMPLETED,
      managementStatus: ReportManagementStatus.OPEN,
      reportType: SafetyReportType.UNSAFE_ACT,
      title: 'Operario sin careta durante soldadura TIG en taller',
      rawMessage:
        'Compañero realizó soldadura TIG sin careta fotosensible y con guantes de tela.',
      imageAnalysis: null,
      formalDescription:
        'Se observó a un operario ejecutando soldadura TIG sin careta fotosensible ni guantes de carnaza, exponiéndose a radiación UV y quemaduras.',
      location: 'Taller de Soldadura - Mesa 3',
      riskLevel: SafetyRiskLevel.CRITICAL,
      hazardCategory: HazardCategory.MECHANICAL,
      recommendedAction:
        'Detener la tarea, realizar refuerzo de inducción en uso obligatorio de EPP y verificar dotación entregada.',
      aiConfidence: 0.89,
      evidenceHash:
        'c4e2f6b8d0a15f7192b3c4d5e6f7081a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e',
      signatureStatus: OtpSignatureStatus.SIGNED_OTP,
      otpCode: '739104',
      signedAt: daysAgo(5),
      closureNotes: null,
      closedAt: null,
      reportedAt: daysAgo(6),
    },
    {
      organizationId: metalOrg.id,
      workerId: requireWorker('573004445566').id,
      reportCode: reportCode(3),
      whatsappMessageId: 'wamid.demo.metal.0003',
      sourceChannel: ReportSourceChannel.WHATSAPP_AUDIO,
      processingStatus: ReportProcessingStatus.COMPLETED,
      managementStatus: ReportManagementStatus.CLOSED,
      reportType: SafetyReportType.NEAR_MISS,
      title: 'Tablero eléctrico sin señalización ni bloqueo de seguridad',
      rawMessage: null,
      audioTranscript:
        'Casi se produce contacto eléctrico al abrir el tablero de la planta porque no tiene señalización de riesgo ni candado de bloqueo.',
      imageAnalysis: null,
      formalDescription:
        'Se identificó tablero eléctrico principal sin señalización de riesgo eléctrico ni dispositivo de bloqueo, con incidente casi accidental durante maniobra de mantenimiento.',
      location: 'Planta Principal - Cuarto Eléctrico',
      riskLevel: SafetyRiskLevel.MEDIUM,
      hazardCategory: HazardCategory.ELECTRICAL,
      recommendedAction:
        'Instalar señalización de riesgo eléctrico, implementar procedimiento LOTO y capacitar al personal de mantenimiento.',
      aiConfidence: 0.87,
      evidenceHash:
        'd5f3a7c9e1b26f82a3c4d5e6f7081920a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6',
      signatureStatus: OtpSignatureStatus.SIGNED_OTP,
      otpCode: '158320',
      signedAt: daysAgo(3),
      closureNotes:
        'Se instaló señalización, se dotó el tablero con candado de bloqueo y se capacitó al equipo de mantenimiento.',
      closedAt: daysAgo(1),
      reportedAt: daysAgo(4),
    },
    {
      organizationId: buildOrg.id,
      workerId: requireWorker('573117778899').id,
      reportCode: reportCode(1),
      whatsappMessageId: 'wamid.demo.build.0001',
      sourceChannel: ReportSourceChannel.WHATSAPP_IMAGE,
      processingStatus: ReportProcessingStatus.COMPLETED,
      managementStatus: ReportManagementStatus.OPEN,
      reportType: SafetyReportType.UNSAFE_CONDITION,
      title: 'Barandas provisionales incompletas en borde de cubierta',
      rawMessage:
        'En el borde de la cubierta de la Torre B faltan módulos de baranda y línea de vida.',
      imageAnalysis:
        'Fotografía muestra borde expuesto de losa en piso 4 sin baranda provisional continua ni punto de anclaje visible.',
      formalDescription:
        'Se evidencia borde de losa sin protección colectiva completa en frente de cubierta, exponiendo a caídas de altura al personal de obra.',
      location: 'Frente Torre B - Cubierta Piso 4',
      riskLevel: SafetyRiskLevel.HIGH,
      hazardCategory: HazardCategory.HEIGHTS,
      recommendedAction:
        'Instalar baranda provisional perimetral y línea de vida antes de reanudar actividades en el borde.',
      aiConfidence: 0.94,
      evidenceHash:
        'e6a4b8d0f2c37a93b4d5e6f708192a31b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7',
      signatureStatus: OtpSignatureStatus.PENDING_OTP,
      otpCode: '906472',
      signedAt: null,
      closureNotes: null,
      closedAt: null,
      reportedAt: daysAgo(1),
    },
    {
      organizationId: buildOrg.id,
      workerId: requireWorker('573006667788').id,
      reportCode: reportCode(2),
      whatsappMessageId: 'wamid.demo.build.0002',
      sourceChannel: ReportSourceChannel.WEB_SIMULATOR,
      processingStatus: ReportProcessingStatus.COMPLETED,
      managementStatus: ReportManagementStatus.IN_PROGRESS,
      reportType: SafetyReportType.UNSAFE_ACT,
      title: 'Trabajador en cubierta sin arnés anclado a línea de vida',
      rawMessage:
        'Se observó oficial de alturas caminando sobre cubierta con arnés puesto pero sin conectar la eslinga.',
      imageAnalysis: null,
      formalDescription:
        'Se identificó personal realizando trabajo en altura sin anclaje efectivo del arnés a línea de vida, incumpliendo estándar de protección contra caídas.',
      location: 'Frente Torre A - Cubierta',
      riskLevel: SafetyRiskLevel.CRITICAL,
      hazardCategory: HazardCategory.HEIGHTS,
      recommendedAction:
        'Suspender actividad, verificar certificación de arnés/eslinga y reforzar control de anclaje permanente.',
      aiConfidence: 0.91,
      evidenceHash:
        'f7b5c9e1a3d48b04c5e6f708192a3b42c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8',
      signatureStatus: OtpSignatureStatus.SIGNED_OTP,
      otpCode: '264815',
      signedAt: daysAgo(2),
      closureNotes: null,
      closedAt: null,
      reportedAt: daysAgo(3),
    },
    {
      organizationId: buildOrg.id,
      workerId: requireWorker('573012334455').id,
      reportCode: reportCode(3),
      whatsappMessageId: 'wamid.demo.build.0003',
      sourceChannel: ReportSourceChannel.WHATSAPP_AUDIO,
      processingStatus: ReportProcessingStatus.COMPLETED,
      managementStatus: ReportManagementStatus.CLOSED,
      reportType: SafetyReportType.NEAR_MISS,
      title: 'Caída de escombros cerca de zona peatonal de obra',
      rawMessage: null,
      audioTranscript:
        'Cayeron restos de concreto desde el piso dos hacia el pasillo de circulación y casi golpean a un ayudante.',
      imageAnalysis: null,
      formalDescription:
        'Se reportó caída de escombros desde nivel superior hacia zona de circulación peatonal sin acordonamiento adecuado, con potencial de lesión a trabajadores.',
      location: 'Frente Torre A - Piso 2',
      riskLevel: SafetyRiskLevel.MEDIUM,
      hazardCategory: HazardCategory.PUBLIC,
      recommendedAction:
        'Acordonar zona inferior, instalar malla de protección y establecer horarios de izaje/descarga de escombros.',
      aiConfidence: 0.85,
      evidenceHash:
        'a8c6d0f2b4e59c15d6f708192a3b4c53d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9',
      signatureStatus: OtpSignatureStatus.SIGNED_OTP,
      otpCode: '615039',
      signedAt: daysAgo(6),
      closureNotes:
        'Se instaló acordonamiento, malla perimetral y charla de refuerzo sobre manejo seguro de escombros.',
      closedAt: daysAgo(2),
      reportedAt: daysAgo(7),
    },
  ];

  for (const report of reportsData) {
    await prisma.safetyReport.upsert({
      where: {
        organizationId_reportCode: {
          organizationId: report.organizationId,
          reportCode: report.reportCode,
        },
      },
      update: {
        workerId: report.workerId,
        whatsappMessageId: report.whatsappMessageId,
        sourceChannel: report.sourceChannel,
        processingStatus: report.processingStatus,
        managementStatus: report.managementStatus,
        reportType: report.reportType,
        title: report.title,
        rawMessage: report.rawMessage,
        audioTranscript: report.audioTranscript,
        imageAnalysis: report.imageAnalysis,
        formalDescription: report.formalDescription,
        location: report.location,
        riskLevel: report.riskLevel,
        hazardCategory: report.hazardCategory,
        recommendedAction: report.recommendedAction,
        aiConfidence: report.aiConfidence,
        evidenceHash: report.evidenceHash,
        signatureStatus: report.signatureStatus,
        otpCode: report.otpCode,
        signedAt: report.signedAt,
        closureNotes: report.closureNotes,
        closedAt: report.closedAt,
        reportedAt: report.reportedAt,
      },
      create: report,
    });
  }

  console.log('Seed completado exitosamente:');
  console.log(
    `- Consultor demo: consultor@sgsst.co / SstAdmin2026* (rol ${consultant.role})`,
  );
  console.log(
    `- Empresas: ${metalOrg.name} (NIT ${metalOrg.nit}) y ${buildOrg.name} (NIT ${buildOrg.nit})`,
  );
  console.log(
    `- Trabajadores demo: ${workersData.length} | Reportes SST demo: ${reportsData.length}`,
  );
}

main()
  .catch((error) => {
    console.error('Error ejecutando seed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
