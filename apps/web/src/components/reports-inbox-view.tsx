'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  FileText,
  FolderArchive,
  Inbox,
  KeyRound,
  Loader2,
  MapPin,
  MessageSquare,
  Minus,
  Mic,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import * as React from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart as RechartsPieChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api';
import {
  CHANNEL_LABEL,
  cn,
  formatColombiaDate,
  formatNumber,
  getInitials,
  HAZARD_CATEGORY_LABEL,
  MANAGEMENT_STATUS_META,
  OTP_SIGNATURE_META,
  PROCESSING_STATUS_LABEL,
  REPORT_TYPE_LABEL,
  RISK_LEVEL_META,
} from '@/lib/utils';
import type {
  ReportManagementStatus,
  ReportStats,
  SafetyReport,
  SafetyRiskLevel,
} from '@/types/sst';

export const HIGH_CRITICAL_RISK_VALUE = 'HIGH_CRITICAL';

export type MobileInboxView = 'summary' | 'evidence';

interface MobileInboxSwitcherProps {
  activeView: MobileInboxView;
  onViewChange: (view: MobileInboxView) => void;
  evidenceCount: number;
}

export function MobileInboxSwitcher({
  activeView,
  onViewChange,
  evidenceCount,
}: MobileInboxSwitcherProps) {
  const reduceMotion = useReducedMotion();
  const tabs: Array<{
    id: MobileInboxView;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'summary', label: 'Resumen', icon: Activity },
    {
      id: 'evidence',
      label: `Evidencias (${formatNumber(evidenceCount)})`,
      icon: Inbox,
    },
  ];

  return (
    <div className="glass-mobile-tabs sticky top-14 z-20 flex shrink-0 items-center px-3 py-2 lg:hidden">
      <div
        role="tablist"
        aria-label="Vista de la bandeja"
        className="glass-pill flex w-full items-center gap-1 rounded-full p-1"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onViewChange(tab.id)}
              className={cn(
                'press-sm relative inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-[12px] font-medium ui-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/45 active:scale-[0.99] motion-reduce:transform-none',
                isActive
                  ? 'text-[#202f36]'
                  : 'text-[#527c8e] hover:bg-white/40 hover:text-[#202f36]',
              )}
            >
              {isActive && (
                <motion.span
                  layoutId="mobile-inbox-tab-pill"
                  className="absolute inset-0 rounded-full bg-white/95 shadow-[0_4px_14px_-6px_rgba(32,47,54,0.3),inset_0_1px_0_rgba(255,255,255,0.95)] ring-1 ring-white/80"
                  transition={
                    reduceMotion
                      ? { duration: 0 }
                      : { type: 'spring', stiffness: 480, damping: 38, mass: 0.6 }
                  }
                />
              )}
              <Icon
                className={cn(
                  'relative z-10 h-3.5 w-3.5 shrink-0',
                  isActive ? 'text-[#344852]' : 'text-[#6f93a2]',
                )}
              />
              <span className="relative z-10 truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface ReportsInboxViewProps {
  organizationId: string;
  organizationName: string;
  selectedReport: SafetyReport | null;
  stats: ReportStats;
  statsLoading?: boolean;
  allReports: SafetyReport[];
  analyticsLoading?: boolean;
  statusFilter: string;
  onStatusFilterChange: (val: string) => void;
  riskFilter: string;
  onRiskFilterChange: (val: string) => void;
  onSelectReport: (report: SafetyReport) => void;
  onClearSelection: () => void;
  onUpdated: (updated: SafetyReport) => void;
  onExport?: () => void;
}

interface ReportsHistoryPanelProps {
  organizationId: string;
  reports: SafetyReport[];
  search: string;
  onSearchChange: (val: string) => void;
  statusFilter: string;
  onStatusFilterChange: (val: string) => void;
  riskFilter: string;
  onRiskFilterChange: (val: string) => void;
  selectedReportId: string | null;
  onSelectReport: (report: SafetyReport) => void;
  onSimulate?: () => void;
  onRefresh?: () => void;
  isFetching?: boolean;
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
}

const REPORT_DATE_FORMATTER = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const RISK_DOT_CLASS: Record<SafetyRiskLevel, string> = {
  LOW: 'bg-[#a5cdd9]',
  MEDIUM: 'bg-[#85b2c1]',
  HIGH: 'bg-[#8a3b2c]',
  CRITICAL: 'bg-[#7a2f21]',
};

function formatReportDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '—';
  const parts = REPORT_DATE_FORMATTER.formatToParts(date);
  const part = (type: string) =>
    parts.find((item) => item.type === type)?.value ?? '';
  return `${part('day')}/${part('month')}/${part('year')} · ${part('hour')}:${part('minute')}`;
}

function formatRelativeTime(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '—';
  const diffMs = Date.now() - date.getTime();
  if (diffMs <= 60_000) return 'ahora';
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

const BOGOTA_KEY_FORMATTER = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const BOGOTA_SHORT_FORMATTER = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: '2-digit',
  month: 'short',
});

const DAY_MS = 86_400_000;

interface DailyBucket {
  key: string;
  label: string;
  total: number;
  open: number;
  inProgress: number;
  highRisk: number;
}

const RISK_CHART_META: Array<{
  key: SafetyRiskLevel;
  label: string;
  color: string;
}> = [
  { key: 'CRITICAL', label: 'Crítico', color: '#344852' },
  { key: 'HIGH', label: 'Alto', color: '#6798aa' },
  { key: 'MEDIUM', label: 'Medio', color: '#85b2c1' },
  { key: 'LOW', label: 'Bajo', color: '#cfe1e8' },
];

function getBogotaDayKey(date: Date): string {
  const parts = BOGOTA_KEY_FORMATTER.formatToParts(date);
  const part = (type: string) =>
    parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function getBogotaShortLabel(date: Date): string {
  const parts = BOGOTA_SHORT_FORMATTER.formatToParts(date);
  const day = parts.find((item) => item.type === 'day')?.value ?? '';
  const month = (parts.find((item) => item.type === 'month')?.value ?? '')
    .replace('.', '')
    .toLowerCase();
  return `${day} ${month}`.trim();
}

function buildDailyBuckets(
  reports: SafetyReport[],
  days = 7,
): DailyBucket[] {
  const now = Date.now();
  const buckets: DailyBucket[] = [];
  const byKey = new Map<string, DailyBucket>();

  for (let i = days - 1; i >= 0; i -= 1) {
    const date = new Date(now - i * DAY_MS);
    const bucket: DailyBucket = {
      key: getBogotaDayKey(date),
      label: getBogotaShortLabel(date),
      total: 0,
      open: 0,
      inProgress: 0,
      highRisk: 0,
    };
    buckets.push(bucket);
    byKey.set(bucket.key, bucket);
  }

  for (const report of reports) {
    const reportedAt = new Date(report.reportedAt);
    if (Number.isNaN(reportedAt.getTime())) continue;
    const bucket = byKey.get(getBogotaDayKey(reportedAt));
    if (!bucket) continue;
    bucket.total += 1;
    if (report.managementStatus === 'OPEN') bucket.open += 1;
    if (report.managementStatus === 'IN_PROGRESS') bucket.inProgress += 1;
    if (
      report.managementStatus !== 'CLOSED' &&
      (report.riskLevel === 'HIGH' || report.riskLevel === 'CRITICAL')
    ) {
      bucket.highRisk += 1;
    }
  }

  return buckets;
}

function computePeriodVariation(
  reports: SafetyReport[],
  predicate: (report: SafetyReport) => boolean,
): number {
  const now = Date.now();
  const recentStart = now - 7 * DAY_MS;
  const previousStart = now - 14 * DAY_MS;
  let recent = 0;
  let previous = 0;

  for (const report of reports) {
    if (!predicate(report)) continue;
    const time = new Date(report.reportedAt).getTime();
    if (Number.isNaN(time) || time > now) continue;
    if (time >= recentStart) recent += 1;
    else if (time >= previousStart) previous += 1;
  }

  if (previous === 0) return recent > 0 ? 100 : 0;
  return Math.round(((recent - previous) / previous) * 100);
}

function GlassChartTooltip({
  active,
  payload,
  label,
  suffix = 'reportes',
}: {
  active?: boolean;
  payload?: ReadonlyArray<{
    name?: string;
    value?: number | string;
    color?: string;
    payload?: { fill?: string };
  }>;
  label?: string | number;
  suffix?: string;
}) {
  if (!active || !payload?.length) return null;

  return (
    <div className="glass-card min-w-[120px] rounded-xl px-3 py-2 text-[10.5px] text-[#202f36] shadow-[0_12px_30px_-16px_rgba(32,47,54,0.35)]">
      {label != null && (
        <p className="mb-1 font-medium text-[#527c8e]">{label}</p>
      )}
      <div className="space-y-0.5">
        {payload.map((entry, index) => {
          const color = entry.color ?? entry.payload?.fill ?? '#6798aa';
          return (
            <div
              key={`${entry.name ?? 'item'}-${index}`}
              className="flex items-center justify-between gap-3"
            >
              <span className="flex items-center gap-1.5 text-[#446574]">
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: color }}
                />
                {entry.name}
              </span>
              <span className="font-mono font-medium tabular-nums text-[#202f36]">
                {typeof entry.value === 'number'
                  ? formatNumber(entry.value)
                  : entry.value}{' '}
                {suffix}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function compactChannelLabel(channel: SafetyReport['sourceChannel']): string {
  return channel === 'WEB_SIMULATOR' ? 'Simulador' : 'WhatsApp';
}

function getReportExcerpt(report: SafetyReport): string {
  const raw =
    report.formalDescription ||
    report.imageAnalysis ||
    report.rawMessage ||
    report.audioTranscript ||
    '';
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (clean) return clean;
  if (
    report.processingStatus === 'PENDING' ||
    report.processingStatus === 'PROCESSING'
  ) {
    return 'Procesando evidencia...';
  }
  if (report.processingStatus === 'FAILED') {
    return 'Error al procesar la evidencia';
  }
  return 'Sin resumen disponible';
}

function ChannelIcon({
  channel,
  className,
}: {
  channel: SafetyReport['sourceChannel'];
  className?: string;
}) {
  if (channel === 'WHATSAPP_IMAGE') {
    return <Camera className={cn('h-3.5 w-3.5', className)} />;
  }
  if (channel === 'WHATSAPP_AUDIO') {
    return <Mic className={cn('h-3.5 w-3.5', className)} />;
  }
  return <MessageSquare className={cn('h-3.5 w-3.5', className)} />;
}

function EvidenceThumb({
  organizationId,
  report,
}: {
  organizationId: string;
  report: SafetyReport;
}) {
  const hasImage = Boolean(
    report.mediaKey && report.mediaMimeType?.startsWith('image/'),
  );
  const [url, setUrl] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!hasImage) {
      setUrl(null);
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    api
      .fetchReportMedia(organizationId, report.id)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setUrl(null);
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [organizationId, report.id, report.mediaKey, report.mediaMimeType, hasImage]);

  if (!hasImage) return null;

  return (
    <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-white/80 bg-white/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
      {url ? (
        <img
          src={url}
          alt=""
          className="enter-fade h-full w-full object-cover"
          loading="lazy"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-[#9ab8c4]">
          <Camera className="h-3.5 w-3.5" />
        </div>
      )}
    </div>
  );
}

function ReportDetailView({
  organizationId,
  report,
  onClose,
  onUpdated,
}: {
  organizationId: string;
  report: SafetyReport;
  onClose: () => void;
  onUpdated: (updated: SafetyReport) => void;
}) {
  const queryClient = useQueryClient();
  const [managementStatus, setManagementStatus] =
    React.useState<ReportManagementStatus>(report.managementStatus);
  const [closureNotes, setClosureNotes] = React.useState(
    report.closureNotes ?? '',
  );
  const [otpInput, setOtpInput] = React.useState('');
  const [pdfUrl, setPdfUrl] = React.useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = React.useState(false);
  const [mediaUrl, setMediaUrl] = React.useState<string | null>(null);
  const [mediaLoading, setMediaLoading] = React.useState(false);
  const [pdfVersion, setPdfVersion] = React.useState(0);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const riskMeta = RISK_LEVEL_META[report.riskLevel];
  const statusMeta = MANAGEMENT_STATUS_META[report.managementStatus];
  const otpMeta = OTP_SIGNATURE_META[report.signatureStatus];
  const confidencePct =
    report.aiConfidence == null
      ? null
      : Math.round(
          report.aiConfidence <= 1
            ? report.aiConfidence * 100
            : report.aiConfidence,
        );
  const hasImageEvidence = Boolean(
    report.mediaKey && report.mediaMimeType?.startsWith('image/'),
  );
  const hasEvidence = Boolean(
    hasImageEvidence ||
      report.audioTranscript ||
      report.rawMessage ||
      report.imageAnalysis,
  );

  React.useEffect(() => {
    let cancelled = false;
    let revokedPdf: string | null = null;
    let revokedMedia: string | null = null;

    setPdfUrl(null);
    setMediaUrl(null);

    if (report.pdfKey) {
      setPdfLoading(true);
      api
        .fetchReportPdf(organizationId, report.id)
        .then((blob) => {
          if (cancelled) return;
          revokedPdf = URL.createObjectURL(blob);
          setPdfUrl(revokedPdf);
        })
        .catch(() => {
          if (!cancelled) setPdfUrl(null);
        })
        .finally(() => {
          if (!cancelled) setPdfLoading(false);
        });
    } else {
      setPdfLoading(false);
    }

    if (
      report.mediaKey &&
      report.mediaMimeType?.startsWith('image/')
    ) {
      setMediaLoading(true);
      api
        .fetchReportMedia(organizationId, report.id)
        .then((blob) => {
          if (cancelled) return;
          revokedMedia = URL.createObjectURL(blob);
          setMediaUrl(revokedMedia);
        })
        .catch(() => {
          if (!cancelled) setMediaUrl(null);
        })
        .finally(() => {
          if (!cancelled) setMediaLoading(false);
        });
    } else {
      setMediaLoading(false);
    }

    return () => {
      cancelled = true;
      if (revokedPdf) URL.revokeObjectURL(revokedPdf);
      if (revokedMedia) URL.revokeObjectURL(revokedMedia);
    };
  }, [
    organizationId,
    report.id,
    report.pdfKey,
    report.mediaKey,
    report.mediaMimeType,
    pdfVersion,
  ]);

  const updateMutation = useMutation({
    mutationFn: (payload: {
      managementStatus?: string;
      closureNotes?: string;
    }) => api.updateReport(organizationId, report.id, payload),
    onSuccess: (updated) => {
      setActionError(null);
      setPdfVersion((v) => v + 1);
      onUpdated(updated);
      queryClient.invalidateQueries({ queryKey: ['reports', organizationId] });
      queryClient.invalidateQueries({ queryKey: ['stats', organizationId] });
      toast.success('Seguimiento guardado', {
        description: 'El acta PDF se está regenerando con los nuevos datos.',
      });
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : 'Error guardando seguimiento',
      );
    },
  });

  const otpMutation = useMutation({
    mutationFn: (code: string) =>
      api.verifyReportOtp(organizationId, report.id, code),
    onSuccess: (updated) => {
      setActionError(null);
      setOtpInput('');
      setPdfVersion((v) => v + 1);
      onUpdated(updated);
      queryClient.invalidateQueries({ queryKey: ['reports', organizationId] });
      toast.success('Firma OTP validada', {
        description: `Acta ${updated.reportCode} confirmada por el trabajador.`,
      });
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : 'Código OTP inválido',
      );
    },
  });

  function handleDownloadPdf() {
    if (!pdfUrl) return;
    const link = document.createElement('a');
    link.href = pdfUrl;
    link.download = `${report.reportCode}.pdf`;
    link.click();
    toast.success('Acta PDF descargada', {
      description: `${report.reportCode}.pdf`,
    });
  }

  return (
    <section className="flex h-full min-h-0 flex-col bg-white/45 lg:bg-transparent">
      <header className="glass-mobile-header flex shrink-0 items-start gap-2.5 px-3 py-3 sm:px-6 lg:border-b lg:border-white/60 lg:bg-white/25 lg:px-6 lg:py-4 lg:shadow-none lg:backdrop-blur-none">
        <button
          type="button"
          onClick={onClose}
          aria-label="Volver al resumen"
          title="Volver al resumen"
          className="glass-pill press-sm inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium text-[#344852] ui-soft hover:bg-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/40 active:scale-[0.99] motion-reduce:transform-none lg:hidden"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Volver al resumen"
          title="Volver al resumen"
          className="press-sm hidden h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#527c8e] ui-soft hover:bg-[#f4f8fa] hover:text-[#202f36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/40 active:scale-[0.99] motion-reduce:transform-none lg:inline-flex"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>

        <div className="min-w-0 flex-1 pt-0.5 lg:pt-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] text-[#527c8e]">
            <span className="font-mono font-medium tabular-nums text-[#446574]">
              {report.reportCode}
            </span>
            <span aria-hidden="true" className="text-[#cfe1e8]">
              ·
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  RISK_DOT_CLASS[report.riskLevel],
                )}
              />
              Riesgo {riskMeta.label}
            </span>
            <span aria-hidden="true" className="text-[#cfe1e8]">
              ·
            </span>
            <span>{statusMeta.label}</span>
          </div>
          <h1
            className="mt-1 break-words text-[16px] font-semibold leading-snug tracking-[-0.015em] text-[#202f36] [overflow-wrap:anywhere] sm:text-[17px]"
            title={report.title}
          >
            {report.title}
          </h1>
          <p className="mt-1 truncate text-[11px] text-[#527c8e]">
            {report.worker.fullName} · {report.worker.area || 'Sin área'} ·{' '}
            <span className="font-mono tabular-nums">
              {formatReportDate(report.reportedAt)}
            </span>
          </p>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4 pt-4 sm:px-6 sm:py-5">
        <div className="grid items-start gap-5 min-[1440px]:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0 space-y-5">
            {/* Resumen estructurado IA */}
            <section className="glass-card p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#446574]">
                  <Sparkles className="h-3.5 w-3.5 text-[#6798aa]" />
                  Resumen IA
                </h2>
                {confidencePct != null && (
                  <span className="font-mono text-[10px] tabular-nums text-[#527c8e]">
                    Confianza {confidencePct}%
                  </span>
                )}
              </div>
              <p className="mt-2.5 break-words text-[13px] leading-relaxed text-[#202f36] [overflow-wrap:anywhere]">
                {report.formalDescription || 'Pendiente de procesamiento por IA.'}
              </p>

              {report.recommendedAction && (
                <div className="mt-4 border-t border-[#e6eff3] pt-3.5">
                  <p className="flex items-center gap-1.5 text-[10.5px] font-medium text-[#527c8e]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Acción recomendada
                  </p>
                  <p className="mt-1.5 break-words text-[12.5px] leading-relaxed text-[#344852] [overflow-wrap:anywhere]">
                    {report.recommendedAction}
                  </p>
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-[#e6eff3] pt-3 text-[10.5px] text-[#527c8e]">
                <span>{REPORT_TYPE_LABEL[report.reportType]}</span>
                <span>{HAZARD_CATEGORY_LABEL[report.hazardCategory]}</span>
                {report.location && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3 w-3" />
                    {report.location}
                  </span>
                )}
                <span>{CHANNEL_LABEL[report.sourceChannel]}</span>
              </div>
            </section>

            {/* Evidencia recibida */}
            {hasEvidence && (
              <section className="space-y-2.5">
                <h2 className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#446574]">
                  <Camera className="h-3.5 w-3.5 text-[#6798aa]" />
                  Evidencia recibida
                </h2>
                <div className="overflow-hidden rounded-2xl border border-white/75">
                  {hasImageEvidence && (
                    <div className="bg-[#f4f8fa]/70 p-3">
                      <div className="flex max-h-[320px] min-h-[180px] items-center justify-center overflow-hidden rounded-xl border border-white/80 bg-white/90">
                        {mediaUrl ? (
                          <img
                            src={mediaUrl}
                            alt={`Evidencia ${report.reportCode}`}
                            className="enter-fade max-h-[300px] max-w-full object-contain"
                          />
                        ) : mediaLoading ? (
                          <Skeleton className="h-56 w-full rounded-none" />
                        ) : (
                          <div className="flex flex-col items-center gap-1.5 text-[#6f93a2]">
                            <Camera className="h-5 w-5" />
                            <span className="text-[10.5px]">
                              Imagen no disponible
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {(report.audioTranscript ||
                    report.rawMessage ||
                    report.imageAnalysis) && (
                    <div className="divide-y divide-[#e6eff3]">
                      {report.audioTranscript && (
                        <div className="p-4">
                          <p className="flex items-center gap-1.5 text-[10.5px] font-medium text-[#527c8e]">
                            <Mic className="h-3.5 w-3.5" />
                            Nota de voz transcrita
                          </p>
                          <p className="mt-2 break-words border-l-2 border-[#cfe1e8] pl-3 text-[12px] leading-relaxed text-[#344852] [overflow-wrap:anywhere]">
                            &ldquo;{report.audioTranscript}&rdquo;
                          </p>
                        </div>
                      )}
                      {report.rawMessage && (
                        <div className="p-4">
                          <p className="flex items-center gap-1.5 text-[10.5px] font-medium text-[#527c8e]">
                            <MessageSquare className="h-3.5 w-3.5" />
                            Mensaje original
                          </p>
                          <p className="mt-2 break-words border-l-2 border-[#cfe1e8] pl-3 text-[12px] leading-relaxed text-[#344852] [overflow-wrap:anywhere]">
                            &ldquo;{report.rawMessage}&rdquo;
                          </p>
                        </div>
                      )}
                      {report.imageAnalysis && (
                        <div className="p-4">
                          <p className="flex items-center gap-1.5 text-[10.5px] font-medium text-[#527c8e]">
                            <Sparkles className="h-3.5 w-3.5" />
                            Análisis visual IA
                          </p>
                          <p className="mt-1.5 break-words text-[11.5px] leading-relaxed text-[#527c8e] [overflow-wrap:anywhere]">
                            {report.imageAnalysis}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* Firma OTP y seguimiento */}
            <section className="glass-card space-y-4 p-4 sm:p-5">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#446574]">
                    <KeyRound className="h-3.5 w-3.5 text-[#6798aa]" />
                    Firma OTP
                  </p>
                  <span className="inline-flex items-center gap-1.5 text-[10.5px] text-[#527c8e]">
                    <span
                      className={cn(
                        'h-1.5 w-1.5 rounded-full',
                        report.signatureStatus === 'SIGNED_OTP'
                          ? 'bg-[#6798aa]'
                          : 'bg-[#b8725d]',
                      )}
                    />
                    {otpMeta.label}
                  </span>
                </div>

                {report.signatureStatus === 'SIGNED_OTP' ? (
                  <p className="mt-1.5 text-[11px] text-[#527c8e]">
                    {report.signedAt
                      ? `Confirmada el ${formatColombiaDate(report.signedAt)}`
                      : 'Firma confirmada por WhatsApp.'}
                  </p>
                ) : (
                  <>
                    <p className="mt-1.5 text-[11px] text-[#527c8e]">
                      El trabajador confirma el reporte con el código de 6
                      dígitos.
                    </p>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (otpInput.trim()) otpMutation.mutate(otpInput.trim());
                      }}
                      className="mt-2.5 flex flex-wrap items-center gap-2"
                    >
                      <input
                        value={otpInput}
                        onChange={(e) =>
                          setOtpInput(e.target.value.replace(/\D/g, ''))
                        }
                        maxLength={6}
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        aria-label="Código OTP de 6 dígitos"
                        placeholder="Código de 6 dígitos"
                        className="glass-pill h-11 w-44 rounded-full px-3.5 font-mono text-base sm:text-sm tabular-nums tracking-[0.25em] text-[#202f36] outline-none ui-soft placeholder:tracking-normal placeholder:text-[#9ab8c4] focus:ring-2 focus:ring-[#85b2c1]/30 lg:h-9 lg:w-40 lg:text-[12px]"
                      />
                      <button
                        type="submit"
                        disabled={
                          otpMutation.isPending ||
                          otpInput.trim().length !== 6
                        }
                        className="press inline-flex h-9 items-center gap-1.5 rounded-full border border-[#cfe1e8] bg-white px-4 text-[11.5px] font-medium text-[#344852] ui-soft hover:border-[#85b2c1] hover:bg-[#f4f8fa] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/40 active:scale-[0.99] disabled:pointer-events-none disabled:opacity-45 motion-reduce:transform-none"
                      >
                        {otpMutation.isPending ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Validando...
                          </>
                        ) : (
                          'Validar OTP'
                        )}
                      </button>
                      {report.otpCode && (
                        <span className="text-[10px] text-[#6f93a2]">
                          Demo{' '}
                          <span className="font-mono font-medium text-[#527c8e]">
                            {report.otpCode}
                          </span>
                        </span>
                      )}
                    </form>
                  </>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  updateMutation.mutate({ managementStatus, closureNotes });
                }}
                className="space-y-3 border-t border-[#e6eff3] pt-4"
              >
                <p className="text-[11.5px] font-medium text-[#446574]">
                  Gestión y cierre
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="block min-w-0">
                    <span className="mb-1.5 block text-[10.5px] text-[#527c8e]">
                      Estado de gestión
                    </span>
                    <div className="relative">
                      <select
                        value={managementStatus}
                        onChange={(e) =>
                          setManagementStatus(
                            e.target.value as ReportManagementStatus,
                          )
                        }
                        className="glass-pill h-11 w-full appearance-none rounded-xl pl-3 pr-8 text-base sm:text-sm font-medium text-[#344852] outline-none ui-soft focus:ring-2 focus:ring-[#85b2c1]/30 lg:h-9 lg:text-[11.5px]"
                      >
                        <option value="OPEN">Abierto</option>
                        <option value="IN_PROGRESS">En gestión</option>
                        <option value="CLOSED">Cerrado</option>
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#527c8e]" />
                    </div>
                  </label>
                  <label className="block min-w-0 sm:col-span-2">
                    <span className="mb-1.5 block text-[10.5px] text-[#527c8e]">
                      Notas de cierre{' '}
                      <span className="text-[#9ab8c4]">
                        (se incluyen en el PDF)
                      </span>
                    </span>
                    <textarea
                      rows={2}
                      value={closureNotes}
                      onChange={(e) => setClosureNotes(e.target.value)}
                      placeholder="Ej. Se aisló el cableado y se instaló señalización."
                      className="glass-pill min-h-[88px] w-full resize-y rounded-xl px-3 py-2 text-base sm:text-sm leading-relaxed text-[#202f36] outline-none ui-soft placeholder:text-[#9ab8c4] focus:ring-2 focus:ring-[#85b2c1]/30 lg:min-h-[76px] lg:text-[11.5px]"
                    />
                  </label>
                </div>

                {actionError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-[#dcb1a4] bg-[#fbf2ef] px-3 py-2 text-[11px] text-[#8a3b2c]"
                  >
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                      {actionError}
                    </span>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={updateMutation.isPending}
                    className="press inline-flex h-9 items-center gap-1.5 rounded-full bg-[#202f36] px-4 text-[11.5px] font-medium text-white shadow-[0_10px_24px_-14px_rgba(32,47,54,0.65)] ui-soft hover:bg-[#344852] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/50 focus-visible:ring-offset-2 active:scale-[0.99] disabled:pointer-events-none disabled:opacity-45 motion-reduce:transform-none"
                  >
                    {updateMutation.isPending ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Guardando...
                      </>
                    ) : (
                      'Guardar y regenerar PDF'
                    )}
                  </button>
                </div>
              </form>
            </section>
          </div>

          {/* Vista previa del Acta PDF */}
          <div className="min-w-0 min-[1440px]:sticky min-[1440px]:top-0">
            <section className="glass-card flex h-[460px] flex-col overflow-hidden sm:h-[520px] min-[1440px]:h-[540px]">
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/70 px-4 py-3">
                <div className="flex min-w-0 items-center gap-2 text-[11.5px] font-medium text-[#344852]">
                  <FileText className="h-4 w-4 shrink-0 text-[#6798aa]" />
                  <span className="truncate">Acta PDF</span>
                </div>
                {pdfUrl && (
                  <a
                    href={pdfUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Abrir acta en una nueva pestaña"
                    title="Abrir en nueva pestaña"
                    className="press-sm inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#527c8e] ui-soft hover:bg-[#f4f8fa] hover:text-[#202f36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/40 active:scale-[0.99] motion-reduce:transform-none"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>

              <div className="min-h-0 flex-1 bg-[#f4f8fa]/60 p-3">
                {pdfUrl ? (
                  <iframe
                    key={pdfVersion}
                    src={pdfUrl}
                    title={`Acta ${report.reportCode}`}
                    className="enter-fade h-full w-full rounded-xl border border-white/80 bg-white/90"
                  />
                ) : pdfLoading ? (
                  <div className="flex h-full flex-col items-center justify-center rounded-xl border border-white/80 bg-white/80 p-6 text-center">
                    <Loader2 className="h-5 w-5 animate-spin text-[#6798aa]" />
                    <p className="mt-2.5 text-[11px] text-[#527c8e]">
                      Cargando vista previa...
                    </p>
                  </div>
                ) : (
                  <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-[#cfe1e8] bg-white p-6 text-center">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#f4f8fa] text-[#6f93a2]">
                      <FileText className="h-4 w-4" />
                    </div>
                    <p className="mt-3 text-[12px] font-medium text-[#344852]">
                      {report.pdfKey
                        ? 'Vista previa no disponible'
                        : 'Acta PDF en generación'}
                    </p>
                    <p className="mt-1 max-w-[220px] text-[10.5px] leading-relaxed text-[#6f93a2]">
                      {report.pdfKey
                        ? 'El documento se regenerará al guardar el seguimiento.'
                        : 'Aparecerá aquí al finalizar el procesamiento de IA.'}
                    </p>
                    {!report.pdfKey && (
                      <span className="mt-2 font-mono text-[10px] text-[#6f93a2]">
                        {PROCESSING_STATUS_LABEL[report.processingStatus]}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="flex shrink-0 items-center justify-between gap-2 border-t border-white/70 px-3 py-3">
                <span className="min-w-0 truncate font-mono text-[10.5px] tabular-nums text-[#6f93a2]">
                  {report.reportCode}.pdf
                </span>
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={!pdfUrl}
                  className="press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[#202f36] px-4 text-[11.5px] font-medium text-white shadow-[0_10px_24px_-14px_rgba(32,47,54,0.65)] ui-soft hover:bg-[#344852] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/50 focus-visible:ring-offset-2 active:scale-[0.99] disabled:pointer-events-none disabled:opacity-45 motion-reduce:transform-none"
                >
                  {pdfLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  Descargar PDF
                </button>
              </div>
            </section>
          </div>
        </div>
      </div>
    </section>
  );
}

function OperationalDashboard({
  organizationName,
  stats,
  statsLoading = false,
  allReports,
  analyticsLoading = false,
  statusFilter,
  onStatusFilterChange,
  riskFilter,
  onRiskFilterChange,
  onSelectReport,
  onExport,
}: {
  organizationName: string;
  stats: ReportStats;
  statsLoading?: boolean;
  allReports: SafetyReport[];
  analyticsLoading?: boolean;
  statusFilter: string;
  onStatusFilterChange: (val: string) => void;
  riskFilter: string;
  onRiskFilterChange: (val: string) => void;
  onSelectReport: (report: SafetyReport) => void;
  onExport?: () => void;
}) {
  const reduceMotion = useReducedMotion();

  const buckets = React.useMemo(
    () => buildDailyBuckets(allReports),
    [allReports],
  );

  const riskCounts = React.useMemo(() => {
    const counts: Record<SafetyRiskLevel, number> = {
      LOW: 0,
      MEDIUM: 0,
      HIGH: 0,
      CRITICAL: 0,
    };
    for (const report of allReports) counts[report.riskLevel] += 1;
    return counts;
  }, [allReports]);

  const riskData = React.useMemo(
    () =>
      RISK_CHART_META.map((meta) => ({
        ...meta,
        value: riskCounts[meta.key],
      })),
    [riskCounts],
  );

  const trendTotal = buckets.reduce((sum, bucket) => sum + bucket.total, 0);
  const closingRate =
    stats.total > 0 ? Math.round((stats.closed / stats.total) * 100) : 0;

  const variations = React.useMemo(
    () => ({
      open: computePeriodVariation(
        allReports,
        (report) => report.managementStatus === 'OPEN',
      ),
      inProgress: computePeriodVariation(
        allReports,
        (report) => report.managementStatus === 'IN_PROGRESS',
      ),
      highRisk: computePeriodVariation(
        allReports,
        (report) =>
          report.managementStatus !== 'CLOSED' &&
          (report.riskLevel === 'HIGH' || report.riskLevel === 'CRITICAL'),
      ),
    }),
    [allReports],
  );

  const priorityReports = React.useMemo(() => {
    const rank: Record<SafetyRiskLevel, number> = {
      LOW: 0,
      MEDIUM: 1,
      HIGH: 2,
      CRITICAL: 3,
    };
    return [...allReports]
      .filter(
        (report) =>
          report.managementStatus !== 'CLOSED' &&
          (report.riskLevel === 'HIGH' || report.riskLevel === 'CRITICAL'),
      )
      .sort((a, b) => {
        const byRisk = rank[b.riskLevel] - rank[a.riskLevel];
        if (byRisk !== 0) return byRisk;
        return (
          new Date(b.reportedAt).getTime() - new Date(a.reportedAt).getTime()
        );
      })
      .slice(0, 3);
  }, [allReports]);

  const isOpenCardActive = statusFilter === 'OPEN' && !riskFilter;
  const isProgressCardActive =
    statusFilter === 'IN_PROGRESS' && !riskFilter;
  const isRiskCardActive =
    riskFilter === HIGH_CRITICAL_RISK_VALUE && !statusFilter;

  const kpiCards = [
    {
      key: 'open',
      label: 'Abiertas',
      hint: 'Pendientes de gestión',
      value: stats.open,
      dataKey: 'open' as const,
      variation: variations.open,
      icon: Inbox,
      active: isOpenCardActive,
      apply: () => {
        if (isOpenCardActive) {
          onStatusFilterChange('');
          onRiskFilterChange('');
        } else {
          onStatusFilterChange('OPEN');
          onRiskFilterChange('');
        }
      },
    },
    {
      key: 'in-progress',
      label: 'En gestión',
      hint: 'Seguimiento en curso',
      value: stats.inProgress,
      dataKey: 'inProgress' as const,
      variation: variations.inProgress,
      icon: Clock,
      active: isProgressCardActive,
      apply: () => {
        if (isProgressCardActive) {
          onStatusFilterChange('');
          onRiskFilterChange('');
        } else {
          onStatusFilterChange('IN_PROGRESS');
          onRiskFilterChange('');
        }
      },
    },
    {
      key: 'high-risk',
      label: 'Riesgo alto/crítico',
      hint: 'Prioridad inmediata',
      value: stats.highOrCriticalOpen,
      dataKey: 'highRisk' as const,
      variation: variations.highRisk,
      icon: ShieldAlert,
      active: isRiskCardActive,
      apply: () => {
        if (isRiskCardActive) {
          onStatusFilterChange('');
          onRiskFilterChange('');
        } else {
          onStatusFilterChange('');
          onRiskFilterChange(HIGH_CRITICAL_RISK_VALUE);
        }
      },
    },
  ];

  return (
    <section className="flex h-full min-h-0 flex-col">
      <header className="hidden shrink-0 flex-wrap items-start justify-between gap-3 border-b border-white/55 px-4 py-4 sm:px-5 lg:flex">
        <div className="flex min-w-0 items-start gap-2.5">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.14em] text-[#527c8e]">
              <Activity className="h-3 w-3 text-[#6798aa]" />
              Resumen operativo
            </p>
            <h1 className="mt-1 break-words text-[19px] font-semibold leading-tight tracking-[-0.025em] text-[#202f36] [overflow-wrap:anywhere] sm:text-[21px]">
              {organizationName}
            </h1>
            <p className="mt-1 text-[11px] text-[#527c8e]">
              Hallazgos, gestión y cierre en tiempo real.
            </p>
          </div>
        </div>

        {onExport && (
          <button
            type="button"
            onClick={onExport}
            className="glass-pill press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[11px] font-medium text-[#344852] ui-soft hover:bg-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/40 active:scale-[0.99] motion-reduce:transform-none"
          >
            <FolderArchive className="h-3.5 w-3.5 text-[#6798aa]" />
            Exportar
          </button>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-5 pt-3 sm:px-5 sm:pt-4 lg:pt-4">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3 lg:gap-4">
            {kpiCards.map((card) => {
              const Icon = card.icon;
              const TrendIcon =
                card.variation > 0
                  ? TrendingUp
                  : card.variation < 0
                    ? TrendingDown
                    : Minus;
              return (
                <button
                  key={card.key}
                  type="button"
                  onClick={card.apply}
                  aria-pressed={card.active}
                  title={card.hint}
                  className={cn(
                    'glass-card press-sm group relative flex min-h-[116px] flex-col justify-between overflow-hidden p-3.5 text-left outline-none ui-soft hover:bg-white/85 focus-visible:ring-2 focus-visible:ring-[#85b2c1]/45 active:scale-[0.995] motion-reduce:transform-none lg:min-h-[148px] lg:p-5',
                    card.key === 'high-risk' && 'col-span-2 lg:col-span-1',
                    card.active && 'bg-white/85 ring-1 ring-[#85b2c1]/55',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[9.5px] font-medium uppercase tracking-[0.1em] text-[#527c8e] lg:text-[10px] lg:tracking-[0.12em]">
                        {card.label}
                      </p>
                      {statsLoading ? (
                        <Skeleton className="mt-1.5 h-6 w-14 lg:mt-2 lg:h-7 lg:w-16" />
                      ) : (
                        <p className="mt-1.5 font-mono text-[23px] font-semibold leading-none tracking-[-0.035em] tabular-nums text-[#202f36] lg:mt-2 lg:text-[27px]">
                          {formatNumber(card.value)}
                        </p>
                      )}
                    </div>
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/65 text-[#446574] ring-1 ring-white/80">
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                  </div>

                  <div className="mt-1.5 h-8 min-w-0 lg:mt-2 lg:h-12">
                    {analyticsLoading ? (
                      <Skeleton className="h-full w-full rounded-lg" />
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart
                          data={buckets}
                          margin={{ top: 3, right: 0, left: 0, bottom: 0 }}
                        >
                          <defs>
                            <linearGradient
                              id={`spark-${card.key}`}
                              x1="0"
                              y1="0"
                              x2="0"
                              y2="1"
                            >
                              <stop
                                offset="0%"
                                stopColor="#6798aa"
                                stopOpacity={0.34}
                              />
                              <stop
                                offset="100%"
                                stopColor="#6798aa"
                                stopOpacity={0}
                              />
                            </linearGradient>
                          </defs>
                          <Area
                            type="monotone"
                            dataKey={card.dataKey}
                            stroke="#6798aa"
                            strokeWidth={1.75}
                            fill={`url(#spark-${card.key})`}
                            dot={false}
                            isAnimationActive={!reduceMotion}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    )}
                  </div>

                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[9.5px] lg:mt-2 lg:text-[10px]">
                    <span className="inline-flex items-center gap-1 font-mono font-medium tabular-nums text-[#446574]">
                      <TrendIcon className="h-3 w-3" />
                      {card.variation > 0 ? '+' : ''}
                      {card.variation}%
                    </span>
                    <span className="truncate text-[#6f93a2]">
                      vs. 7d previos
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-2.5 lg:gap-3 xl:grid-cols-2">
            <section className="glass-card flex min-h-0 min-w-0 flex-col p-3.5 sm:p-4 lg:min-h-[248px]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-[12px] font-semibold tracking-[-0.01em] text-[#202f36]">
                    Tendencia de hallazgos
                  </h2>
                  <p className="mt-0.5 text-[10.5px] text-[#527c8e]">
                    Reportes recibidos · últimos 7 días
                  </p>
                </div>
                <span className="glass-pill shrink-0 rounded-full px-2.5 py-1 font-mono text-[10px] font-medium tabular-nums text-[#446574]">
                  {analyticsLoading ? '—' : formatNumber(trendTotal)} total
                </span>
              </div>

              <div className="mt-2.5 h-[132px] min-w-0 lg:mt-3 lg:h-[150px]">
                {analyticsLoading ? (
                  <Skeleton className="h-full w-full rounded-xl" />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={buckets}
                      margin={{ top: 6, right: 4, left: -24, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient
                          id="glass-trend-fill"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop
                            offset="0%"
                            stopColor="#6798aa"
                            stopOpacity={0.36}
                          />
                          <stop
                            offset="100%"
                            stopColor="#6798aa"
                            stopOpacity={0.02}
                          />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        vertical={false}
                        stroke="rgba(82, 124, 142, 0.14)"
                        strokeDasharray="3 6"
                      />
                      <XAxis
                        dataKey="label"
                        tickLine={false}
                        axisLine={false}
                        interval="preserveStartEnd"
                        minTickGap={18}
                        tick={{ fill: '#6f93a2', fontSize: 10 }}
                        tickMargin={4}
                        dy={6}
                      />
                      <YAxis
                        allowDecimals={false}
                        tickLine={false}
                        axisLine={false}
                        tick={{ fill: '#6f93a2', fontSize: 10 }}
                        width={34}
                      />
                      <RechartsTooltip
                        content={<GlassChartTooltip />}
                        cursor={{
                          stroke: 'rgba(103, 152, 170, 0.28)',
                          strokeWidth: 1,
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="total"
                        name="Reportados"
                        stroke="#6798aa"
                        strokeWidth={2.25}
                        fill="url(#glass-trend-fill)"
                        dot={false}
                        activeDot={{
                          r: 4,
                          stroke: '#ffffff',
                          strokeWidth: 2,
                          fill: '#6798aa',
                        }}
                        isAnimationActive={!reduceMotion}
                        animationDuration={450}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </section>

            <section className="glass-card flex min-h-0 min-w-0 flex-col p-3.5 sm:p-4 lg:min-h-[248px]">
              <div className="min-w-0">
                <h2 className="text-[12px] font-semibold tracking-[-0.01em] text-[#202f36]">
                  Distribución por riesgo
                </h2>
                <p className="mt-0.5 text-[10.5px] text-[#527c8e]">
                  Todos los hallazgos registrados
                </p>
              </div>

              {analyticsLoading ? (
                <div className="mt-3 flex flex-1 items-center gap-3">
                  <Skeleton className="h-[124px] w-[124px] shrink-0 rounded-full lg:h-[140px] lg:w-[140px]" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-3 w-full" />
                    <Skeleton className="h-3 w-5/6" />
                    <Skeleton className="h-3 w-4/5" />
                    <Skeleton className="h-3 w-3/4" />
                  </div>
                </div>
              ) : (
                <div className="mt-2 flex flex-1 items-center gap-3">
                  <div className="relative h-[132px] w-[132px] shrink-0 lg:h-[148px] lg:w-[148px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <RechartsPieChart>
                        <Pie
                          data={riskData}
                          dataKey="value"
                          nameKey="label"
                          cx="50%"
                          cy="50%"
                          innerRadius="61%"
                          outerRadius="90%"
                          paddingAngle={3}
                          cornerRadius={5}
                          stroke="rgba(255,255,255,0.9)"
                          strokeWidth={1.5}
                          isAnimationActive={!reduceMotion}
                          animationDuration={450}
                        >
                          {riskData.map((entry) => (
                            <Cell key={entry.key} fill={entry.color} />
                          ))}
                        </Pie>
                        <RechartsTooltip
                          content={<GlassChartTooltip />}
                        />
                      </RechartsPieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      <span className="font-mono text-[20px] font-semibold leading-none tabular-nums tracking-[-0.03em] text-[#202f36]">
                        {closingRate}%
                      </span>
                      <span className="mt-1 text-[9px] font-medium uppercase tracking-[0.12em] text-[#527c8e]">
                        Cierre
                      </span>
                    </div>
                  </div>

                  <ul className="min-w-0 flex-1 space-y-2">
                    {riskData.map((item) => {
                      const share =
                        stats.total > 0
                          ? Math.round((item.value / stats.total) * 100)
                          : 0;
                      return (
                        <li
                          key={item.key}
                          className="flex items-center justify-between gap-2 text-[10.5px]"
                        >
                          <span className="flex min-w-0 items-center gap-1.5 text-[#446574]">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: item.color }}
                            />
                            <span className="truncate">{item.label}</span>
                          </span>
                          <span className="shrink-0 font-mono tabular-nums text-[#344852]">
                            {formatNumber(item.value)}
                            <span className="text-[#6f93a2]"> · {share}%</span>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </section>
          </div>

          <section className="glass-card p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-[12px] font-semibold tracking-[-0.01em] text-[#202f36]">
                  Atención inmediata
                </h2>
                <p className="mt-0.5 text-[10.5px] text-[#527c8e]">
                  Hallazgos críticos y de alto riesgo pendientes
                </p>
              </div>
              <span className="glass-pill shrink-0 rounded-full px-2.5 py-1 font-mono text-[10px] font-medium tabular-nums text-[#446574]">
                {analyticsLoading ? '—' : priorityReports.length}
              </span>
            </div>

            {analyticsLoading ? (
              <div className="mt-3 space-y-2">
                <Skeleton className="h-10 w-full rounded-xl" />
                <Skeleton className="h-10 w-full rounded-xl" />
                <Skeleton className="h-10 w-3/4 rounded-xl" />
              </div>
            ) : priorityReports.length === 0 ? (
              <div className="mt-3 flex items-center gap-2.5 rounded-xl bg-white/45 px-3 py-3 ring-1 ring-white/70">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#eef5f8] text-[#6798aa]">
                  <CheckCircle2 className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11.5px] font-medium text-[#202f36]">
                    Sin hallazgos críticos pendientes
                  </p>
                  <p className="mt-0.5 text-[10.5px] text-[#527c8e]">
                    La operación está al día en prioridades altas.
                  </p>
                </div>
              </div>
            ) : (
              <ul className="mt-2.5 divide-y divide-white/65">
                {priorityReports.map((report) => (
                  <li key={report.id}>
                    <button
                      type="button"
                      onClick={() => onSelectReport(report)}
                      className="press-sm group flex w-full items-center gap-2.5 rounded-xl px-2 py-2.5 text-left ui-soft hover:bg-white/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/40 active:scale-[0.995] motion-reduce:transform-none"
                    >
                      <span
                        className={cn(
                          'h-2 w-2 shrink-0 rounded-full',
                          RISK_DOT_CLASS[report.riskLevel],
                        )}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span
                          className="block truncate text-[11.5px] font-medium text-[#202f36]"
                          title={report.title}
                        >
                          {report.title}
                        </span>
                        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[10px] text-[#527c8e]">
                          <span className="font-mono tabular-nums text-[#446574]">
                            {report.reportCode}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">
                            {report.worker.fullName}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="shrink-0 font-mono tabular-nums">
                            {formatRelativeTime(report.reportedAt)}
                          </span>
                        </span>
                      </span>
                      <span className="hidden shrink-0 rounded-full bg-white/60 px-2 py-0.5 text-[9.5px] font-medium text-[#527c8e] ring-1 ring-white/80 sm:inline-flex">
                        {RISK_LEVEL_META[report.riskLevel].label}
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#6f93a2] transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transform-none" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </section>
  );
}

export function ReportsInboxView({
  organizationId,
  organizationName,
  selectedReport,
  stats,
  statsLoading = false,
  allReports,
  analyticsLoading = false,
  statusFilter,
  onStatusFilterChange,
  riskFilter,
  onRiskFilterChange,
  onSelectReport,
  onClearSelection,
  onUpdated,
  onExport,
}: ReportsInboxViewProps) {
  const reduceMotion = useReducedMotion();
  const transition = reduceMotion
    ? { duration: 0 }
    : { duration: 0.22, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <AnimatePresence mode="wait" initial={false}>
        {selectedReport ? (
          <motion.div
            key={`detail-${selectedReport.id}`}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={transition}
          >
            <ReportDetailView
              organizationId={organizationId}
              report={selectedReport}
              onClose={onClearSelection}
              onUpdated={onUpdated}
            />
          </motion.div>
        ) : (
          <motion.div
            key="operational-dashboard"
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={transition}
          >
            <OperationalDashboard
              organizationName={organizationName}
              stats={stats}
              statsLoading={statsLoading}
              allReports={allReports}
              analyticsLoading={analyticsLoading}
              statusFilter={statusFilter}
              onStatusFilterChange={onStatusFilterChange}
              riskFilter={riskFilter}
              onRiskFilterChange={onRiskFilterChange}
              onSelectReport={onSelectReport}
              onExport={onExport}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function ReportsHistoryPanel({
  organizationId,
  reports,
  search,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  riskFilter,
  onRiskFilterChange,
  selectedReportId,
  onSelectReport,
  onSimulate,
  onRefresh,
  isFetching = false,
  isLoading = false,
  isError = false,
  onRetry,
}: ReportsHistoryPanelProps) {
  const hasActiveFilters = Boolean(search || statusFilter || riskFilter);
  const statusChips = [
    {
      key: 'all',
      label: 'Todas',
      active: !statusFilter && !riskFilter,
      apply: () => {
        onStatusFilterChange('');
        onRiskFilterChange('');
      },
    },
    {
      key: 'open',
      label: 'Abiertas',
      active: statusFilter === 'OPEN' && !riskFilter,
      apply: () => {
        onStatusFilterChange('OPEN');
        onRiskFilterChange('');
      },
    },
    {
      key: 'in-progress',
      label: 'En gestión',
      active: statusFilter === 'IN_PROGRESS' && !riskFilter,
      apply: () => {
        onStatusFilterChange('IN_PROGRESS');
        onRiskFilterChange('');
      },
    },
    {
      key: 'closed',
      label: 'Cerradas',
      active: statusFilter === 'CLOSED' && !riskFilter,
      apply: () => {
        onStatusFilterChange('CLOSED');
        onRiskFilterChange('');
      },
    },
  ];

  function clearFilters() {
    onSearchChange('');
    onStatusFilterChange('');
    onRiskFilterChange('');
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2 pt-3 lg:pb-2.5 lg:pt-4">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="truncate text-[13px] font-semibold tracking-[-0.01em] text-[#202f36]">
            Evidencias recientes
          </h2>
          <span className="glass-pill shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] tabular-nums text-[#446574]">
            {isLoading ? '—' : formatNumber(reports.length)}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isFetching}
              aria-label="Sincronizar evidencias"
              title="Sincronizar"
              className="glass-pill press-sm inline-flex h-8 w-8 items-center justify-center rounded-full text-[#527c8e] ui-soft hover:bg-white/80 hover:text-[#202f36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/40 active:scale-[0.99] disabled:opacity-45 motion-reduce:transform-none"
            >
              <RefreshCw
                className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')}
              />
            </button>
          )}
        </div>
      </div>

      <div className="shrink-0 px-4 pb-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6f93a2]" />
          <input
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            aria-label="Buscar evidencias"
            placeholder="Buscar evidencias..."
            className="glass-pill h-11 w-full rounded-full pl-9 pr-9 text-base sm:text-sm text-[#202f36] outline-none ui-soft placeholder:text-[#6f93a2] focus:bg-white/80 focus:ring-2 focus:ring-[#85b2c1]/25 lg:h-9 lg:pl-8 lg:pr-8 lg:text-[11.5px]"
          />
          {search && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Limpiar búsqueda"
              className="press-sm absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-[#527c8e] ui-soft hover:bg-white/80 hover:text-[#202f36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/40 active:scale-[0.99] motion-reduce:transform-none lg:right-2 lg:h-5 lg:w-5"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      <div className="glass-pill no-scrollbar mx-4 mb-2 flex shrink-0 items-center gap-0.5 overflow-x-auto rounded-full p-1">
        {statusChips.map((chip) => (
          <button
            key={chip.key}
            type="button"
            onClick={chip.apply}
            aria-pressed={chip.active}
            className={cn(
              'press-sm relative inline-flex h-8 shrink-0 items-center rounded-full px-3 text-[12px] font-medium ui-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/40 active:scale-[0.99] motion-reduce:transform-none lg:h-6 lg:px-2.5 lg:text-[10.5px]',
              chip.active
                ? 'text-[#202f36]'
                : 'text-[#527c8e] hover:bg-white/45 hover:text-[#202f36]',
            )}
          >
            {chip.active && (
              <motion.span
                layoutId="history-filter-pill"
                className="absolute inset-0 rounded-full bg-white/90 shadow-[0_2px_10px_rgba(32,47,54,0.08),inset_0_1px_0_rgba(255,255,255,0.95)]"
                transition={{
                  type: 'spring',
                  stiffness: 480,
                  damping: 38,
                  mass: 0.6,
                }}
              />
            )}
            <span className="relative z-10">{chip.label}</span>
          </button>
        ))}
        {riskFilter === HIGH_CRITICAL_RISK_VALUE && (
          <button
            type="button"
            onClick={() => onRiskFilterChange('')}
            aria-label="Quitar filtro de riesgo alto o crítico"
            className="press-sm relative inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-white/85 px-3 text-[12px] font-medium text-[#202f36] shadow-[0_2px_10px_rgba(32,47,54,0.08)] ui-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/40 active:scale-[0.99] motion-reduce:transform-none lg:h-6 lg:px-2.5 lg:text-[10.5px]"
          >
            Alto/crítico
            <X className="h-3 w-3 text-[#527c8e]" />
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4 lg:pb-2">
        <p className="sr-only" aria-live="polite">
          {isLoading
            ? 'Cargando evidencias'
            : isError
              ? 'Error cargando evidencias'
              : `Mostrando ${formatNumber(reports.length)} ${
                  reports.length === 1 ? 'evidencia' : 'evidencias'
                }`}
        </p>

        {isLoading ? (
          <ul className="space-y-1 px-1">
            {Array.from({ length: 6 }).map((_, i) => (
              <li key={i} className="flex items-start gap-2.5 px-1.5 py-2.5">
                <Skeleton className="h-7 w-7 shrink-0 rounded-full" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className="h-3 w-4/5" />
                  <Skeleton className="h-2.5 w-full" />
                  <Skeleton className="h-2.5 w-1/2" />
                </div>
              </li>
            ))}
          </ul>
        ) : isError ? (
          <div className="flex flex-col items-center justify-center px-4 py-10 text-center">
            <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[#e3c4ba] bg-[#fbf2ef] text-[#8a3b2c]">
              <AlertCircle className="h-4 w-4" />
            </div>
            <p className="mt-3 text-[12px] font-medium text-[#202f36]">
              No se pudieron cargar las evidencias
            </p>
            <p className="mt-1 text-[10.5px] leading-relaxed text-[#527c8e]">
              Verifica la conexión e intenta de nuevo.
            </p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="glass-pill press-sm mt-3 inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[11px] font-medium text-[#446574] ui-soft hover:bg-white/80 hover:text-[#202f36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/40 active:scale-[0.99] motion-reduce:transform-none"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reintentar
              </button>
            )}
          </div>
        ) : reports.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-10 text-center">
            <div className="glass-pill flex h-10 w-10 items-center justify-center rounded-full text-[#527c8e]">
              <Inbox className="h-4 w-4" />
            </div>
            <p className="mt-3 max-w-[240px] break-words text-[12px] font-medium text-[#202f36] [overflow-wrap:anywhere]">
              {hasActiveFilters
                ? 'Sin evidencias para estos filtros'
                : 'Aún no hay evidencias'}
            </p>
            <p className="mt-1 max-w-[250px] break-words text-[10.5px] leading-relaxed text-[#527c8e]">
              {hasActiveFilters
                ? 'Prueba con otra búsqueda o limpia los filtros.'
                : 'Cuando un operario reporte por WhatsApp aparecerá aquí.'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="glass-pill press-sm mt-3 inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[11px] font-medium text-[#446574] ui-soft hover:bg-white/80 hover:text-[#202f36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/40 active:scale-[0.99] motion-reduce:transform-none"
              >
                <X className="h-3 w-3" />
                Limpiar filtros
              </button>
            )}
          </div>
        ) : (
          <ul className="space-y-1 px-0.5">
            {reports.map((report) => {
              const isSelected = selectedReportId === report.id;
              const excerpt = getReportExcerpt(report);
              return (
                <li key={report.id}>
                  <button
                    type="button"
                    onClick={() => onSelectReport(report)}
                    aria-current={isSelected ? 'true' : undefined}
                    className={cn(
                      'press-sm group flex w-full items-start gap-2.5 rounded-2xl px-3 py-3 text-left ui-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/40 active:scale-[0.99] motion-reduce:transform-none lg:px-2.5 lg:py-2.5',
                      isSelected
                        ? 'bg-white/80 shadow-[0_4px_16px_rgba(32,47,54,0.06),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-white/85'
                        : 'hover:bg-white/55',
                    )}
                  >
                    <div
                      className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/70 text-[11px] font-medium text-[#446574] ring-1 ring-inset ring-white/85 lg:h-7 lg:w-7 lg:text-[10px]"
                      aria-hidden="true"
                    >
                      {getInitials(report.worker.fullName)}
                      <span
                        className={cn(
                          'absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white',
                          RISK_DOT_CLASS[report.riskLevel],
                        )}
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className="min-w-0 flex-1 truncate text-[13px] font-medium leading-5 text-[#202f36] lg:text-[12px] lg:leading-4"
                          title={report.title}
                        >
                          {report.title}
                        </p>
                        <span
                          className="shrink-0 font-mono text-[10px] leading-4 tabular-nums text-[#6f93a2]"
                          title={formatReportDate(report.reportedAt)}
                        >
                          {formatRelativeTime(report.reportedAt)}
                        </span>
                      </div>
                      <p
                        className="mt-0.5 truncate text-[11.5px] leading-4 text-[#527c8e] lg:text-[10.5px]"
                        title={excerpt}
                      >
                        {excerpt}
                      </p>
                      <div className="mt-1 flex min-w-0 items-center gap-1.5 text-[11px] text-[#6f93a2] lg:text-[10px]">
                        <span className="truncate">
                          {report.worker.fullName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex shrink-0 items-center gap-1">
                          <ChannelIcon
                            channel={report.sourceChannel}
                            className="h-3 w-3"
                          />
                          {compactChannelLabel(report.sourceChannel)}
                        </span>
                      </div>
                    </div>

                    <EvidenceThumb
                      organizationId={organizationId}
                      report={report}
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {onSimulate && (
        <div className="shrink-0 border-t border-white/60 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:pb-3">
          <button
            type="button"
            onClick={onSimulate}
            className="press flex h-11 w-full items-center justify-center gap-1.5 rounded-full bg-[#202f36] px-4 text-sm font-medium text-white shadow-[0_12px_28px_-14px_rgba(32,47,54,0.7)] ui-soft hover:bg-[#344852] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/50 focus-visible:ring-offset-2 active:scale-[0.99] motion-reduce:transform-none lg:h-10 lg:text-[11.5px]"
          >
            <Plus className="h-4 w-4" />
            Simular reporte WhatsApp
          </button>
        </div>
      )}
    </div>
  );
}
