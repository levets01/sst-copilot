'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  KeyRound,
  Loader2,
  MessageSquare,
  Mic,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import * as React from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';
import {
  CHANNEL_LABEL,
  formatColombiaDate,
  getInitials,
  HAZARD_CATEGORY_LABEL,
  MANAGEMENT_STATUS_META,
  MANAGEMENT_STATUS_TONE,
  OTP_SIGNATURE_META,
  OTP_SIGNATURE_TONE,
  REPORT_TYPE_LABEL,
  RISK_LEVEL_META,
  RISK_LEVEL_TONE,
} from '@/lib/utils';
import type { ReportManagementStatus, SafetyReport } from '@/types/sst';

interface SplitScreenReportModalProps {
  organizationId: string;
  report: SafetyReport | null;
  onClose: () => void;
  onUpdated: (updated: SafetyReport) => void;
}

function SectionTitle({
  icon: Icon,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <h4 className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-500">
      <Icon className="h-3.5 w-3.5 text-ink-400" />
      {children}
    </h4>
  );
}

export function SplitScreenReportModal({
  organizationId,
  report: reportProp,
  onClose,
  onUpdated,
}: SplitScreenReportModalProps) {
  const queryClient = useQueryClient();
  const [managementStatus, setManagementStatus] =
    React.useState<ReportManagementStatus>('OPEN');
  const [closureNotes, setClosureNotes] = React.useState('');
  const [otpInput, setOtpInput] = React.useState('');
  const [pdfUrl, setPdfUrl] = React.useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = React.useState(false);
  const [mediaUrl, setMediaUrl] = React.useState<string | null>(null);
  const [pdfVersion, setPdfVersion] = React.useState(0);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [displayReport, setDisplayReport] = React.useState<SafetyReport | null>(
    reportProp,
  );

  // Conserva el último reporte mientras el modal hace su transición de salida.
  const activeReport = reportProp ?? displayReport;

  React.useEffect(() => {
    if (reportProp) setDisplayReport(reportProp);
  }, [reportProp]);

  React.useEffect(() => {
    if (!activeReport) return;
    setManagementStatus(activeReport.managementStatus);
    setClosureNotes(activeReport.closureNotes ?? '');
    setOtpInput('');
    setActionError(null);
  }, [activeReport]);

  React.useEffect(() => {
    if (!activeReport) {
      setPdfUrl(null);
      setPdfLoading(false);
      setMediaUrl(null);
      return;
    }

    let cancelled = false;
    let revokedPdf: string | null = null;
    let revokedMedia: string | null = null;

    setPdfUrl(null);
    setMediaUrl(null);

    if (activeReport.pdfKey) {
      setPdfLoading(true);
      api
        .fetchReportPdf(organizationId, activeReport.id)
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
      setPdfUrl(null);
      setPdfLoading(false);
    }

    if (
      activeReport.mediaKey &&
      activeReport.mediaMimeType?.startsWith('image/')
    ) {
      api
        .fetchReportMedia(organizationId, activeReport.id)
        .then((blob) => {
          if (cancelled) return;
          revokedMedia = URL.createObjectURL(blob);
          setMediaUrl(revokedMedia);
        })
        .catch(() => {
          if (!cancelled) setMediaUrl(null);
        });
    } else {
      setMediaUrl(null);
    }

    return () => {
      cancelled = true;
      if (revokedPdf) URL.revokeObjectURL(revokedPdf);
      if (revokedMedia) URL.revokeObjectURL(revokedMedia);
    };
  }, [organizationId, activeReport, pdfVersion]);

  const updateMutation = useMutation({
    mutationFn: (payload: {
      managementStatus?: string;
      closureNotes?: string;
    }) => {
      if (!activeReport) throw new Error('Reporte no seleccionado');
      return api.updateReport(organizationId, activeReport.id, payload);
    },
    onSuccess: (updated) => {
      setActionError(null);
      setPdfVersion((v) => v + 1);
      onUpdated(updated);
      queryClient.invalidateQueries({ queryKey: ['reports', organizationId] });
      queryClient.invalidateQueries({ queryKey: ['stats', organizationId] });
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : 'Error guardando seguimiento',
      );
    },
  });

  const otpMutation = useMutation({
    mutationFn: (code: string) => {
      if (!activeReport) throw new Error('Reporte no seleccionado');
      return api.verifyReportOtp(organizationId, activeReport.id, code);
    },
    onSuccess: (updated) => {
      setActionError(null);
      setOtpInput('');
      setPdfVersion((v) => v + 1);
      onUpdated(updated);
      queryClient.invalidateQueries({ queryKey: ['reports', organizationId] });
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : 'Código OTP inválido',
      );
    },
  });

  if (!activeReport) return null;
  const report = activeReport;

  const riskMeta = RISK_LEVEL_META[report.riskLevel];
  const statusMeta = MANAGEMENT_STATUS_META[report.managementStatus];
  const otpMeta = OTP_SIGNATURE_META[report.signatureStatus];
  const confidencePct =
    report.aiConfidence == null
      ? null
      : Math.round(
          report.aiConfidence <= 1 ? report.aiConfidence * 100 : report.aiConfidence,
        );
  const hasEvidence = Boolean(
    report.mediaKey ||
      report.audioTranscript ||
      report.rawMessage ||
      report.imageAnalysis,
  );
  const hasImageEvidence = Boolean(
    report.mediaKey && report.mediaMimeType?.startsWith('image/'),
  );

  function handleDownloadPdf() {
    if (!pdfUrl) return;
    const link = document.createElement('a');
    link.href = pdfUrl;
    link.download = `${report.reportCode}.pdf`;
    link.click();
  }

  return (
    <Modal
      open={Boolean(reportProp)}
      onClose={onClose}
      title={`${report.reportCode} · ${report.title}`}
      subtitle={`Recibido el ${formatColombiaDate(report.reportedAt)} · ${CHANNEL_LABEL[report.sourceChannel]}`}
      maxWidthClass="max-w-7xl"
      bodyClassName="p-0"
      headerRight={
        <div className="flex items-center gap-2">
          <span className="hidden md:inline-flex">
            <Badge tone={RISK_LEVEL_TONE[report.riskLevel]} dot>
              Riesgo {riskMeta.label}
            </Badge>
          </span>
          {pdfUrl && (
            <Button type="button" size="sm" onClick={handleDownloadPdf}>
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Descargar PDF</span>
            </Button>
          )}
        </div>
      }
    >
      <div
        key={report.id}
        className="split-report-grid grid grid-cols-1 divide-y divide-ink-900/[0.08] lg:grid-cols-12 lg:divide-x lg:divide-y-0"
      >
        {/* Panel izquierdo: evidencia y gestión */}
        <div className="space-y-5 bg-paper-50 p-4 sm:p-5 lg:col-span-6 lg:overflow-y-auto">
          {/* Trabajador y metadatos */}
          <div className="enter-rise">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ink-900/[0.05] text-xs font-semibold text-ink-600 ring-1 ring-inset ring-ink-900/[0.06]">
                  {getInitials(report.worker.fullName)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-400">
                    Trabajador reportante
                  </p>
                  <p
                    className="mt-0.5 truncate text-sm font-semibold text-ink-900"
                    title={report.worker.fullName}
                  >
                    {report.worker.fullName}
                  </p>
                  <p className="mt-0.5 break-words text-xs text-ink-500 [overflow-wrap:anywhere]">
                    {report.worker.jobTitle} · CC{' '}
                    <span className="font-mono tabular-nums text-ink-700">
                      {report.worker.documentNumber}
                    </span>{' '}
                    ·{' '}
                    <span className="font-mono tabular-nums">
                      +{report.worker.phoneNumber}
                    </span>
                  </p>
                </div>
              </div>
              <Badge tone={MANAGEMENT_STATUS_TONE[report.managementStatus]} dot>
                {statusMeta.label}
              </Badge>
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-ink-900/[0.07] pt-4 text-xs sm:grid-cols-3">
              <div className="min-w-0">
                <dt className="text-[10px] font-medium uppercase tracking-[0.12em] text-ink-400">
                  Tipo de evento
                </dt>
                <dd className="mt-1 break-words font-medium text-ink-800 [overflow-wrap:anywhere]">
                  {REPORT_TYPE_LABEL[report.reportType]}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[10px] font-medium uppercase tracking-[0.12em] text-ink-400">
                  Peligro GTC-45
                </dt>
                <dd className="mt-1 break-words font-medium text-ink-800 [overflow-wrap:anywhere]">
                  {HAZARD_CATEGORY_LABEL[report.hazardCategory]}
                </dd>
              </div>
              <div className="col-span-2 min-w-0 sm:col-span-1">
                <dt className="text-[10px] font-medium uppercase tracking-[0.12em] text-ink-400">
                  Ubicación reportada
                </dt>
                <dd className="mt-1 break-words font-medium text-ink-800 [overflow-wrap:anywhere]">
                  {report.location || 'No especificada'}
                </dd>
              </div>
            </dl>
          </div>

          {/* Evidencia cruda */}
          {hasEvidence && (
            <div
              className="enter-rise space-y-2.5"
              style={{ transitionDelay: '25ms' }}
            >
              <SectionTitle icon={MessageSquare}>
                Evidencia cruda recibida por WhatsApp
              </SectionTitle>

              <div className="divide-y divide-ink-900/[0.06] overflow-hidden rounded-xl border border-ink-900/[0.08] bg-paper-50">
                {hasImageEvidence && (
                  <div className="p-3.5">
                    <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-ink-600">
                      <Camera className="h-3.5 w-3.5 text-ink-400" />
                      Fotografía original enviada en campo
                    </div>
                    <div className="flex h-64 items-center justify-center overflow-hidden rounded-[9px] border border-ink-900/[0.07] bg-paper-100/70">
                      {mediaUrl ? (
                        <img
                          src={mediaUrl}
                          alt={`Evidencia ${report.reportCode}`}
                          className="enter-fade max-h-full max-w-full object-contain"
                        />
                      ) : (
                        <Skeleton className="h-full w-full rounded-none" />
                      )}
                    </div>
                  </div>
                )}

                {report.audioTranscript && (
                  <div className="p-4">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-ink-600">
                      <Mic className="h-3.5 w-3.5 text-moss-700" />
                      Transcripción de nota de voz (Whisper)
                    </div>
                    <p className="mt-2 break-words border-l-2 border-moss-300 pl-3 text-[13px] leading-relaxed text-ink-700 [overflow-wrap:anywhere]">
                      &ldquo;{report.audioTranscript}&rdquo;
                    </p>
                  </div>
                )}

                {report.rawMessage && (
                  <div className="p-4">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-ink-600">
                      <MessageSquare className="h-3.5 w-3.5 text-moss-700" />
                      Mensaje escrito original
                    </div>
                    <p className="mt-2 break-words border-l-2 border-moss-300 pl-3 text-[13px] leading-relaxed text-ink-700 [overflow-wrap:anywhere]">
                      &ldquo;{report.rawMessage}&rdquo;
                    </p>
                  </div>
                )}

                {report.imageAnalysis && (
                  <div className="p-4">
                    <p className="flex items-center gap-1.5 text-[11px] font-medium text-ink-600">
                      <Sparkles className="h-3.5 w-3.5 text-ink-400" />
                      Inspección visual automatizada (IA)
                    </p>
                    <p className="mt-1.5 break-words text-xs leading-relaxed text-ink-600 [overflow-wrap:anywhere]">
                      {report.imageAnalysis}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Estructuración técnica IA */}
          <div
            className="enter-rise space-y-2.5"
            style={{ transitionDelay: '50ms' }}
          >
            <SectionTitle icon={ShieldAlert}>
              Estructuración técnica SG-SST
            </SectionTitle>
            <div className="space-y-3.5 rounded-xl border border-ink-900/[0.08] bg-paper-50 p-4">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-[11px] font-medium text-ink-600">
                    <ShieldAlert className="h-3.5 w-3.5 text-ink-400" />
                    Descripción formal para auditoría
                  </p>
                  {confidencePct != null && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-[5px] border border-ink-900/10 bg-ink-900/[0.035] px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-ink-600">
                      <Sparkles className="h-3 w-3 text-ink-400" />
                      IA {confidencePct}%
                    </span>
                  )}
                </div>
                <p className="mt-2 break-words text-[13px] leading-relaxed text-ink-800 [overflow-wrap:anywhere]">
                  {report.formalDescription || 'Pendiente de procesamiento'}
                </p>
              </div>
              <div className="rounded-[9px] border border-moss-600/15 bg-moss-50/70 p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-medium text-moss-700">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  Medida de intervención recomendada
                </p>
                <p className="mt-1 break-words text-[13px] leading-relaxed text-moss-900/90 [overflow-wrap:anywhere]">
                  {report.recommendedAction || 'Sin recomendación registrada'}
                </p>
              </div>
              {report.evidenceHash && (
                <div className="border-t border-ink-900/[0.07] pt-2.5 text-[10px] text-ink-400">
                  <span className="font-medium uppercase tracking-[0.1em]">
                    Hash SHA-256:
                  </span>{' '}
                  <span className="break-all font-mono text-ink-500">
                    {report.evidenceHash}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Firma OTP */}
          <div
            className="enter-rise rounded-xl border border-ink-900/[0.08] bg-paper-50 p-4"
            style={{ transitionDelay: '75ms' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-ink-900/[0.05] text-ink-500">
                  <KeyRound className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-ink-900">
                    Firma digital por OTP WhatsApp
                  </p>
                  <p className="break-words text-[11px] leading-relaxed text-ink-500">
                    {report.signatureStatus === 'SIGNED_OTP' && report.signedAt
                      ? `Confirmada el ${formatColombiaDate(report.signedAt)}`
                      : 'El trabajador confirma su reporte respondiendo el código de 6 dígitos.'}
                  </p>
                </div>
              </div>
              <Badge tone={OTP_SIGNATURE_TONE[report.signatureStatus]} dot>
                {otpMeta.label}
              </Badge>
            </div>

            {report.signatureStatus === 'PENDING_OTP' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (otpInput.trim()) otpMutation.mutate(otpInput.trim());
                }}
                className="mt-3 flex flex-wrap items-center gap-2 border-t border-ink-900/[0.07] pt-3"
              >
                <Input
                  value={otpInput}
                  onChange={(e) =>
                    setOtpInput(e.target.value.replace(/\D/g, ''))
                  }
                  maxLength={6}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  aria-label="Código OTP de 6 dígitos"
                  placeholder="Código de 6 dígitos"
                  className="w-44 font-mono tracking-widest tabular-nums"
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="outline"
                  disabled={
                    otpMutation.isPending || otpInput.trim().length !== 6
                  }
                >
                  {otpMutation.isPending ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Validando...
                    </>
                  ) : (
                    'Validar OTP'
                  )}
                </Button>
                {report.otpCode && (
                  <span className="text-[10px] text-ink-400">
                    Código demo:{' '}
                    <span className="font-mono font-medium text-ink-600">
                      {report.otpCode}
                    </span>
                  </span>
                )}
              </form>
            )}
          </div>

          {/* Seguimiento y cierre */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateMutation.mutate({ managementStatus, closureNotes });
            }}
            className="enter-rise space-y-3 rounded-xl border border-ink-900/[0.08] bg-paper-50 p-4"
            style={{ transitionDelay: '100ms' }}
          >
            <h4 className="text-xs font-semibold text-ink-900">
              Seguimiento y cierre SST
            </h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="min-w-0">
                <label className="mb-1.5 block text-[11px] font-medium text-ink-600">
                  Estado de gestión
                </label>
                <Select
                  value={managementStatus}
                  onChange={(e) =>
                    setManagementStatus(
                      e.target.value as ReportManagementStatus,
                    )
                  }
                  className="h-9 text-xs"
                >
                  <option value="OPEN">Abierto</option>
                  <option value="IN_PROGRESS">En gestión</option>
                  <option value="CLOSED">Cerrado</option>
                </Select>
              </div>
              <div className="min-w-0 sm:col-span-2">
                <label className="mb-1.5 block text-[11px] font-medium text-ink-600">
                  Notas de cierre{' '}
                  <span className="font-normal text-ink-400">
                    (se estampan en el PDF)
                  </span>
                </label>
                <Textarea
                  rows={2}
                  value={closureNotes}
                  onChange={(e) => setClosureNotes(e.target.value)}
                  placeholder="Ej. Se aisló cableado y se instaló señalización."
                  className="min-h-[72px]"
                />
              </div>
            </div>

            {actionError && (
              <div
                role="alert"
                className="flex enter-rise-fast items-start gap-2 rounded-[9px] border border-danger-500/20 bg-danger-50/70 px-3 py-2 text-xs text-danger-700"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                  {actionError}
                </span>
              </div>
            )}

            <div className="flex justify-end">
              <Button
                type="submit"
                size="sm"
                disabled={updateMutation.isPending}
              >
                {updateMutation.isPending ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Actualizando acta...
                  </>
                ) : (
                  'Guardar y regenerar PDF'
                )}
              </Button>
            </div>
          </form>
        </div>

        {/* Panel derecho: vista previa PDF */}
        <div
          className="enter-rise flex min-h-[360px] flex-col bg-paper-100/60 lg:col-span-6 lg:min-h-0"
          style={{ transitionDelay: '40ms' }}
        >
          <div className="flex items-center justify-between gap-2 border-b border-ink-900/[0.08] bg-paper-50 px-4 py-2.5">
            <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-ink-700">
              <FileText className="h-3.5 w-3.5 shrink-0 text-ink-400" />
              <span className="truncate">
                Vista previa — Acta Legal PDF ({report.reportCode})
              </span>
            </div>
            {pdfUrl && (
              <a
                href={pdfUrl}
                target="_blank"
                rel="noreferrer"
                className="press-sm inline-flex shrink-0 items-center gap-1 rounded-[6px] px-2 py-1 text-[11px] font-medium text-ink-600 transition-colors duration-150 ease-out-strong hover:bg-ink-900/[0.05] hover:text-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-600/40"
              >
                <ExternalLink className="h-3 w-3" />
                Abrir
              </a>
            )}
          </div>

          <div className="flex-1 p-3">
            {pdfUrl ? (
              <iframe
                key={pdfVersion}
                src={pdfUrl}
                title={`Acta ${report.reportCode}`}
                className="enter-fade h-full min-h-[320px] w-full rounded-[9px] border border-ink-900/10 bg-white"
              />
            ) : pdfLoading ? (
              <div className="flex h-full flex-col items-center justify-center rounded-[9px] border border-ink-900/[0.08] bg-paper-50 p-6 text-center">
                <Loader2 className="h-6 w-6 animate-spin text-moss-600" />
                <p className="mt-3 text-xs font-medium text-ink-600">
                  Generando vista previa del acta...
                </p>
              </div>
            ) : (
              <div className="flex h-full flex-col items-center justify-center rounded-[9px] border border-dashed border-ink-900/15 bg-paper-50/70 p-6 text-center">
                <div className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-ink-900/10 bg-paper-100 text-ink-400">
                  <FileText className="h-5 w-5" />
                </div>
                <p className="mt-3 text-sm font-medium text-ink-700">
                  Acta PDF en generación
                </p>
                <p className="mt-1 max-w-xs text-xs leading-relaxed text-ink-500">
                  El documento aparecerá aquí automáticamente al finalizar el
                  procesamiento de IA.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
