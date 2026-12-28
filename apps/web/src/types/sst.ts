export type ArlRiskLevel = 'I' | 'II' | 'III' | 'IV' | 'V';
export type ReportManagementStatus = 'OPEN' | 'IN_PROGRESS' | 'CLOSED';
export type ReportProcessingStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'FAILED';
export type SafetyReportType =
  | 'UNSAFE_CONDITION'
  | 'UNSAFE_ACT'
  | 'NEAR_MISS'
  | 'EPP_DELIVERY';
export type SafetyRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type HazardCategory =
  | 'LOCATIVE'
  | 'MECHANICAL'
  | 'ELECTRICAL'
  | 'HEIGHTS'
  | 'CHEMICAL'
  | 'ERGONOMIC'
  | 'BIOLOGICAL'
  | 'PUBLIC'
  | 'OTHER';
export type ReportSourceChannel =
  | 'WHATSAPP_TEXT'
  | 'WHATSAPP_AUDIO'
  | 'WHATSAPP_IMAGE'
  | 'WEB_SIMULATOR';
export type EppComplianceStatus = 'UP_TO_DATE' | 'PENDING' | 'EXPIRED';
export type OtpSignatureStatus = 'PENDING_OTP' | 'SIGNED_OTP';

export interface User {
  id: string;
  email: string;
  fullName: string;
  role: 'CONSULTANT' | 'ADMIN';
}

export interface Organization {
  id: string;
  name: string;
  nit: string;
  economicActivity?: string | null;
  arlName?: string | null;
  riskLevel: ArlRiskLevel;
  legalRepresentative?: string | null;
  whatsappBotNumber?: string | null;
  address?: string | null;
  city?: string | null;
  logoKey?: string | null;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
  memberRole?: 'OWNER' | 'EDITOR' | 'VIEWER';
  _count?: {
    workers: number;
    safetyReports: number;
  };
}

export interface Worker {
  id: string;
  organizationId: string;
  fullName: string;
  documentNumber: string;
  phoneNumber: string;
  jobTitle: string;
  area?: string | null;
  eppStatus: EppComplianceStatus;
  eppLastDeliveredAt?: string | null;
  eppNotes?: string | null;
  lastWhatsappReminderAt?: string | null;
  isActive: boolean;
  _count?: {
    safetyReports: number;
  };
}

export interface SafetyReport {
  id: string;
  organizationId: string;
  workerId: string;
  reportCode: string;
  whatsappMessageId?: string | null;
  sourceChannel: ReportSourceChannel;
  processingStatus: ReportProcessingStatus;
  processingError?: string | null;
  managementStatus: ReportManagementStatus;
  reportType: SafetyReportType;
  title: string;
  rawMessage?: string | null;
  audioTranscript?: string | null;
  imageAnalysis?: string | null;
  formalDescription?: string | null;
  location?: string | null;
  riskLevel: SafetyRiskLevel;
  hazardCategory: HazardCategory;
  recommendedAction?: string | null;
  eppItems?: string[];
  aiConfidence?: number | null;
  mediaKey?: string | null;
  mediaMimeType?: string | null;
  pdfKey?: string | null;
  evidenceHash?: string | null;
  signatureStatus: OtpSignatureStatus;
  otpCode?: string | null;
  signedAt?: string | null;
  closureNotes?: string | null;
  closedAt?: string | null;
  reportedAt: string;
  worker: {
    id: string;
    fullName: string;
    documentNumber: string;
    jobTitle: string;
    area?: string | null;
    phoneNumber: string;
  };
}

export interface ReportStats {
  total: number;
  open: number;
  inProgress: number;
  closed: number;
  highOrCriticalOpen: number;
}

export interface AuthResponse {
  accessToken: string;
  user: User;
  organizations: Organization[];
}
