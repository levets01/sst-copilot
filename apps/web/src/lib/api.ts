import type {
  AuthResponse,
  Organization,
  ReportStats,
  SafetyReport,
  Worker,
} from '@/types/sst';
import type {
  BlobDownload,
  CreateOrganizationPayload,
  CreateWorkerPayload,
  ProfileResponse,
  RegisterPayload,
  ReportFilters,
  SafetyReportDetail,
  SendReminderResponse,
  SimulateReportPayload,
  SimulatedSafetyReport,
  UpdateOrganizationPayload,
  UpdateReportPayload,
  UpdateWorkerPayload,
} from '@/lib/api/types';

const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api'
).replace(/\/+$/, '');

const TOKEN_STORAGE_KEY = 'sgsst_access_token';

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

function extractErrorMessage(payload: unknown, status: number): string {
  if (payload && typeof payload === 'object' && 'message' in payload) {
    const rawMessage = (payload as { message?: unknown }).message;
    if (Array.isArray(rawMessage)) {
      const joined = rawMessage
        .filter((item): item is string => typeof item === 'string')
        .join('. ');
      if (joined) return joined;
    } else if (typeof rawMessage === 'string' && rawMessage.trim()) {
      return rawMessage;
    }
  }
  if (typeof payload === 'string' && payload.trim()) {
    return payload.trim();
  }
  return `Error ${status}`;
}

async function parseErrorResponse(response: Response): Promise<string> {
  const text = await response.text().catch(() => '');
  if (!text) return `Error ${response.status}`;
  try {
    return extractErrorMessage(JSON.parse(text), response.status);
  } catch {
    return text.slice(0, 400) || `Error ${response.status}`;
  }
}

async function apiFetch(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  try {
    return await fetch(`${API_BASE}${path}`, init);
  } catch {
    throw new ApiError(
      `No se pudo conectar con la API (${API_BASE}). Verifica que el backend esté disponible.`,
      0,
    );
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const isFormData =
    typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (
    options.body !== undefined &&
    options.body !== null &&
    !isFormData &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await apiFetch(path, {
    ...options,
    headers,
  });

  if (!response.ok) {
    throw new ApiError(await parseErrorResponse(response), response.status);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  if (!text) {
    return undefined as T;
  }

  try {
    return JSON.parse(text) as T;
  } catch {
    return text as T;
  }
}

function parseContentDispositionFilename(
  disposition: string | null,
): string | null {
  if (!disposition) return null;

  const utf8Match = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(disposition);
  if (utf8Match?.[1]) {
    const raw = utf8Match[1].trim().replace(/^"|"$/g, '');
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }

  const quotedMatch = /filename\s*=\s*"([^"]*)"/i.exec(disposition);
  if (quotedMatch?.[1]) {
    return quotedMatch[1];
  }

  const plainMatch = /filename\s*=\s*([^;]+)/i.exec(disposition);
  const plain = plainMatch?.[1]?.trim();
  return plain || null;
}

async function requestBlobWithHeaders(
  path: string,
): Promise<BlobDownload> {
  const token = getStoredToken();
  const headers = new Headers();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await apiFetch(path, { headers });
  if (!response.ok) {
    throw new ApiError(await parseErrorResponse(response), response.status);
  }

  return {
    blob: await response.blob(),
    filename: parseContentDispositionFilename(
      response.headers.get('content-disposition'),
    ),
    contentType: response.headers.get('content-type'),
  };
}

async function requestBlob(path: string): Promise<Blob> {
  const result = await requestBlobWithHeaders(path);
  return result.blob;
}

function queryString(params: Record<string, string | undefined>): string {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      searchParams.set(key, value);
    }
  }
  const qs = searchParams.toString();
  return qs ? `?${qs}` : '';
}

export const api = {
  login: (email: string, password: string) =>
    request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  register: (payload: RegisterPayload) =>
    request<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  me: () => request<ProfileResponse>('/auth/me'),

  listOrganizations: () => request<Organization[]>('/organizations'),

  getOrganization: (organizationId: string) =>
    request<Organization>(`/organizations/${organizationId}`),

  createOrganization: (payload: CreateOrganizationPayload) =>
    request<Organization>('/organizations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateOrganization: (
    organizationId: string,
    payload: UpdateOrganizationPayload,
  ) =>
    request<Organization>(`/organizations/${organizationId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deactivateOrganization: (organizationId: string) =>
    request<Organization>(`/organizations/${organizationId}`, {
      method: 'DELETE',
    }),

  fetchOrganizationLogo: (organizationId: string) =>
    requestBlob(`/organizations/${organizationId}/logo`),

  uploadOrganizationLogo: (organizationId: string, file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return request<Organization>(`/organizations/${organizationId}/logo`, {
      method: 'POST',
      body: formData,
    });
  },

  listWorkers: (organizationId: string, search?: string) =>
    request<Worker[]>(
      `/organizations/${organizationId}/workers${queryString({ search })}`,
    ),

  createWorker: (
    organizationId: string,
    payload: CreateWorkerPayload,
  ) =>
    request<Worker>(`/organizations/${organizationId}/workers`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getWorker: (organizationId: string, workerId: string) =>
    request<Worker>(
      `/organizations/${organizationId}/workers/${workerId}`,
    ),

  updateWorker: (
    organizationId: string,
    workerId: string,
    payload: UpdateWorkerPayload,
  ) =>
    request<Worker>(`/organizations/${organizationId}/workers/${workerId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteWorker: (organizationId: string, workerId: string) =>
    request<Worker>(`/organizations/${organizationId}/workers/${workerId}`, {
      method: 'DELETE',
    }),

  sendWorkerWhatsappReminder: (
    organizationId: string,
    workerId: string,
    message?: string,
  ) =>
    request<SendReminderResponse>(
      `/organizations/${organizationId}/workers/${workerId}/whatsapp-reminder`,
      {
        method: 'POST',
        body: JSON.stringify(message !== undefined ? { message } : {}),
      },
    ),

  listReports: (organizationId: string, filters?: ReportFilters) =>
    request<SafetyReport[]>(
      `/organizations/${organizationId}/reports${queryString({
        managementStatus: filters?.managementStatus,
        riskLevel: filters?.riskLevel,
        reportType: filters?.reportType,
        search: filters?.search,
      })}`,
    ),

  getReportStats: (organizationId: string) =>
    request<ReportStats>(`/organizations/${organizationId}/reports/stats`),

  getReport: (organizationId: string, reportId: string) =>
    request<SafetyReportDetail>(
      `/organizations/${organizationId}/reports/${reportId}`,
    ),

  updateReport: (
    organizationId: string,
    reportId: string,
    payload: UpdateReportPayload,
  ) =>
    request<SafetyReport>(
      `/organizations/${organizationId}/reports/${reportId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    ),

  verifyReportOtp: (
    organizationId: string,
    reportId: string,
    otpCode: string,
  ) =>
    request<SafetyReport>(
      `/organizations/${organizationId}/reports/${reportId}/verify-otp`,
      {
        method: 'POST',
        body: JSON.stringify({ otpCode }),
      },
    ),

  simulateReport: (
    organizationId: string,
    payload: SimulateReportPayload,
  ) => {
    const formData = new FormData();
    formData.append('workerId', payload.workerId);
    if (payload.text) formData.append('text', payload.text);
    if (payload.file) formData.append('file', payload.file);
    return request<SimulatedSafetyReport>(
      `/organizations/${organizationId}/reports/simulate`,
      {
        method: 'POST',
        body: formData,
      },
    );
  },

  simulateWhatsappReport: (
    organizationId: string,
    payload: SimulateReportPayload,
  ) => {
    const formData = new FormData();
    formData.append('workerId', payload.workerId);
    if (payload.text) formData.append('text', payload.text);
    if (payload.file) formData.append('file', payload.file);
    return request<SimulatedSafetyReport>(
      `/organizations/${organizationId}/whatsapp/simulate`,
      {
        method: 'POST',
        body: formData,
      },
    );
  },

  fetchReportPdf: (
    organizationId: string,
    reportId: string,
    download = false,
  ) =>
    requestBlob(
      `/organizations/${organizationId}/reports/${reportId}/pdf${queryString(
        { download: download ? '1' : undefined },
      )}`,
    ),

  fetchReportMedia: (organizationId: string, reportId: string) =>
    requestBlob(
      `/organizations/${organizationId}/reports/${reportId}/media`,
    ),

  exportAuditZip: (
    organizationId: string,
    startDate?: string,
    endDate?: string,
  ) =>
    requestBlobWithHeaders(
      `/organizations/${organizationId}/reports/export-zip${queryString({
        startDate,
        endDate,
      })}`,
    ),
};
