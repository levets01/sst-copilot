import type {
  ArlRiskLevel,
  EppComplianceStatus,
  Organization,
  ReportManagementStatus,
  SafetyReport,
  SafetyReportType,
  SafetyRiskLevel,
  User,
  Worker,
} from '@/types/sst';

/** SafetyReportType ya contempla EPP_DELIVERY en `types/sst.ts`. */
export type ApiSafetyReportType = SafetyReportType;

export interface RegisterPayload {
  email: string;
  password: string;
  fullName: string;
  organizationName?: string;
  organizationNit?: string;
}

export interface ProfileResponse extends User {
  organizations: Organization[];
}

/** Campos aceptados por CreateOrganizationDto (ValidationPipe con forbidNonWhitelisted). */
export interface CreateOrganizationPayload {
  name: string;
  nit: string;
  economicActivity?: string | null;
  arlName?: string | null;
  riskLevel?: ArlRiskLevel;
  address?: string | null;
  city?: string | null;
}

/** Campos aceptados por UpdateOrganizationDto. */
export interface UpdateOrganizationPayload {
  name?: string;
  nit?: string;
  economicActivity?: string | null;
  arlName?: string | null;
  riskLevel?: ArlRiskLevel;
  address?: string | null;
  city?: string | null;
  isActive?: boolean;
}

/** Campos aceptados por CreateWorkerDto. */
export interface CreateWorkerPayload {
  fullName: string;
  documentNumber: string;
  phoneNumber: string;
  jobTitle: string;
  area?: string | null;
  eppStatus?: EppComplianceStatus;
  eppLastDeliveredAt?: string | null;
  eppNotes?: string | null;
}

/** Campos aceptados por UpdateWorkerDto. */
export interface UpdateWorkerPayload {
  fullName?: string;
  documentNumber?: string;
  phoneNumber?: string;
  jobTitle?: string;
  area?: string | null;
  eppStatus?: EppComplianceStatus;
  eppLastDeliveredAt?: string | null;
  eppNotes?: string | null;
  isActive?: boolean;
}

export interface ReportFilters {
  managementStatus?: ReportManagementStatus | (string & {});
  riskLevel?: SafetyRiskLevel | (string & {});
  reportType?: ApiSafetyReportType | (string & {});
  search?: string;
}

/** Campos aceptados por UpdateReportDto. */
export interface UpdateReportPayload {
  managementStatus?: ReportManagementStatus | (string & {});
  closureNotes?: string;
}

export interface SimulateReportPayload {
  workerId: string;
  text?: string;
  file?: File | null;
}

/**
 * POST /reports/simulate devuelve el reporte recién creado sin include de worker.
 * El worker aparece cuando el reporte se consulta/lista de nuevo.
 */
export type SimulatedSafetyReport = Omit<SafetyReport, 'worker'> & {
  worker?: SafetyReport['worker'];
};

/** GET /reports/:reportId incluye organization y worker completos. */
export interface SafetyReportDetail extends Omit<SafetyReport, 'worker'> {
  organization: Organization;
  worker: SafetyReport['worker'];
}

export interface SendReminderResponse {
  sent: boolean;
  sentAt: string;
  messagePreview: string;
  worker: Worker;
}

export interface BlobDownload {
  blob: Blob;
  filename: string | null;
  contentType: string | null;
}
