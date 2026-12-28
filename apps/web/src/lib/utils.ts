import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type {
  EppComplianceStatus,
  HazardCategory,
  OtpSignatureStatus,
  ReportManagementStatus,
  ReportProcessingStatus,
  ReportSourceChannel,
  SafetyReportType,
  SafetyRiskLevel,
} from '@/types/sst';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export const REPORT_TYPE_LABEL: Record<SafetyReportType, string> = {
  UNSAFE_CONDITION: 'Condición Insegura',
  UNSAFE_ACT: 'Acto Inseguro',
  NEAR_MISS: 'Casi Accidente',
  EPP_DELIVERY: 'Entrega de EPP',
};

export const RISK_LEVEL_META: Record<
  SafetyRiskLevel,
  { label: string; className: string }
> = {
  LOW: {
    label: 'Bajo',
    className: 'bg-moss-50 text-moss-700 border-moss-600/20',
  },
  MEDIUM: {
    label: 'Medio',
    className: 'bg-clay-50 text-clay-700 border-clay-500/20',
  },
  HIGH: {
    label: 'Alto',
    className: 'bg-clay-50 text-clay-700 border-clay-500/25',
  },
  CRITICAL: {
    label: 'Crítico',
    className: 'bg-danger-50 text-danger-700 border-danger-500/20',
  },
};

export const MANAGEMENT_STATUS_META: Record<
  ReportManagementStatus,
  { label: string; className: string }
> = {
  OPEN: {
    label: 'Abierto',
    className: 'bg-ink-900/[0.035] text-ink-600 border-ink-900/10',
  },
  IN_PROGRESS: {
    label: 'En gestión',
    className: 'bg-clay-50 text-clay-700 border-clay-500/20',
  },
  CLOSED: {
    label: 'Cerrado',
    className: 'bg-moss-50 text-moss-700 border-moss-600/20',
  },
};

export const OTP_SIGNATURE_META: Record<
  OtpSignatureStatus,
  { label: string; className: string }
> = {
  PENDING_OTP: {
    label: 'Pendiente firma OTP',
    className: 'bg-clay-50 text-clay-700 border-clay-500/20',
  },
  SIGNED_OTP: {
    label: 'Firmado OTP',
    className: 'bg-moss-50 text-moss-700 border-moss-600/20',
  },
};

export const EPP_STATUS_META: Record<
  EppComplianceStatus,
  { label: string; className: string }
> = {
  UP_TO_DATE: {
    label: 'Dotación al día',
    className: 'bg-moss-50 text-moss-700 border-moss-600/20',
  },
  PENDING: {
    label: 'Pendiente entrega',
    className: 'bg-clay-50 text-clay-700 border-clay-500/20',
  },
  EXPIRED: {
    label: 'Renovación vencida',
    className: 'bg-danger-50 text-danger-700 border-danger-500/20',
  },
};

export const PROCESSING_STATUS_LABEL: Record<ReportProcessingStatus, string> = {
  PENDING: 'En cola',
  PROCESSING: 'Procesando IA',
  COMPLETED: 'Acta lista',
  FAILED: 'Error',
};

export const HAZARD_CATEGORY_LABEL: Record<HazardCategory, string> = {
  LOCATIVE: 'Locativo',
  MECHANICAL: 'Mecánico',
  ELECTRICAL: 'Eléctrico',
  HEIGHTS: 'Alturas',
  CHEMICAL: 'Químico',
  ERGONOMIC: 'Biomecánico',
  BIOLOGICAL: 'Biológico',
  PUBLIC: 'Público / Tránsito',
  OTHER: 'Otro',
};

export const CHANNEL_LABEL: Record<ReportSourceChannel, string> = {
  WHATSAPP_TEXT: 'WhatsApp Texto',
  WHATSAPP_AUDIO: 'WhatsApp Voz',
  WHATSAPP_IMAGE: 'WhatsApp Foto',
  WEB_SIMULATOR: 'Simulador Web',
};

export function formatColombiaDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: 'America/Bogota',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function formatColombiaShortDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  }).format(date);
}

export const RISK_LEVEL_TONE: Record<
  SafetyRiskLevel,
  'emerald' | 'amber' | 'orange' | 'red'
> = {
  LOW: 'emerald',
  MEDIUM: 'amber',
  HIGH: 'orange',
  CRITICAL: 'red',
};

export const RISK_LEVEL_BAR: Record<SafetyRiskLevel, string> = {
  LOW: 'bg-moss-500',
  MEDIUM: 'bg-clay-500',
  HIGH: 'bg-clay-600',
  CRITICAL: 'bg-danger-500',
};

export const MANAGEMENT_STATUS_TONE: Record<
  ReportManagementStatus,
  'slate' | 'amber' | 'emerald'
> = {
  OPEN: 'slate',
  IN_PROGRESS: 'amber',
  CLOSED: 'emerald',
};

export const OTP_SIGNATURE_TONE: Record<
  OtpSignatureStatus,
  'amber' | 'emerald'
> = {
  PENDING_OTP: 'amber',
  SIGNED_OTP: 'emerald',
};

export const EPP_STATUS_TONE: Record<
  EppComplianceStatus,
  'emerald' | 'amber' | 'red'
> = {
  UP_TO_DATE: 'emerald',
  PENDING: 'amber',
  EXPIRED: 'red',
};

const NAME_SUFFIXES = new Set(['jr', 'sr', 'ii', 'iii', 'iv', 'v']);

const graphemeSegmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

function firstGrapheme(value: string): string {
  if (!value) return '';
  if (graphemeSegmenter) {
    for (const { segment } of graphemeSegmenter.segment(value)) {
      return segment;
    }
  }
  return Array.from(value)[0] ?? '';
}

export function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';

  const withoutSuffix = parts.filter((part, index) => {
    if (index !== parts.length - 1) return true;
    return !NAME_SUFFIXES.has(part.toLowerCase().replace(/\./g, ''));
  });
  const meaningful = withoutSuffix.length > 0 ? withoutSuffix : parts;

  if (meaningful.length === 1) {
    const graphemes = graphemeSegmenter
      ? Array.from(graphemeSegmenter.segment(meaningful[0]), (s) => s.segment)
      : Array.from(meaningful[0]);
    return graphemes.slice(0, 2).join('').toUpperCase();
  }

  return `${firstGrapheme(meaningful[0])}${firstGrapheme(
    meaningful[meaningful.length - 1],
  )}`.toUpperCase();
}

export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('es-CO').format(value);
}

export function formatCount(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (Math.abs(value) >= 10000) {
    return new Intl.NumberFormat('es-CO', {
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(value);
  }
  return formatNumber(value);
}

export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('es-CO', { notation: 'compact' }).format(value);
}
