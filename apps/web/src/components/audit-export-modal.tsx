'use client';

import {
  AlertCircle,
  Calendar,
  Download,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  Image as ImageIcon,
  Info,
  Loader2,
} from 'lucide-react';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

interface AuditExportModalProps {
  open: boolean;
  organizationId: string;
  organizationName: string;
  onClose: () => void;
}

type Preset = '30d' | 'year' | 'all' | 'custom';

const STRUCTURE_ITEMS = [
  {
    icon: FileText,
    label: '01_Entregas_EPP/',
    hint: 'Actas de entrega de EPP',
  },
  {
    icon: FileText,
    label: '02_Condiciones_Inseguras/',
    hint: 'Actas PDF',
  },
  {
    icon: FileText,
    label: '03_Inspecciones/',
    hint: 'Actos y casi accidentes',
  },
  {
    icon: ImageIcon,
    label: '04_Evidencias_Multimedia/',
    hint: 'Fotos y audios originales',
  },
  {
    icon: FileSpreadsheet,
    label: 'Resumen_Auditoria_SGSST.csv',
    hint: 'Trazabilidad y Hash SHA-256',
  },
  {
    icon: FileSpreadsheet,
    label: 'Matriz_Trabajadores_EPP.csv',
    hint: 'Estado dotación EPP',
  },
];

export function AuditExportModal({
  open,
  organizationId,
  organizationName,
  onClose,
}: AuditExportModalProps) {
  const [startDate, setStartDate] = React.useState('');
  const [endDate, setEndDate] = React.useState('');
  const [preset, setPreset] = React.useState<Preset>('all');
  const [downloading, setDownloading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  function applyPreset(next: Preset) {
    setPreset(next);
    const now = new Date();
    const toYmd = (d: Date) => d.toISOString().slice(0, 10);

    if (next === 'all') {
      setStartDate('');
      setEndDate('');
      return;
    }
    if (next === '30d') {
      const start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      setStartDate(toYmd(start));
      setEndDate(toYmd(now));
      return;
    }
    setStartDate(`${now.getFullYear()}-01-01`);
    setEndDate(toYmd(now));
  }

  async function handleExport(e: React.FormEvent) {
    e.preventDefault();
    setDownloading(true);
    setError(null);
    try {
      const { blob, filename } = await api.exportAuditZip(
        organizationId,
        startDate || undefined,
        endDate || undefined,
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename ?? 'Auditoria_SGSST.zip';
      link.click();
      URL.revokeObjectURL(url);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo generar el paquete de auditoría',
      );
    } finally {
      setDownloading(false);
    }
  }

  const presets: Array<{ id: Preset; label: string }> = [
    { id: '30d', label: 'Últimos 30 días' },
    { id: 'year', label: 'Año actual' },
    { id: 'all', label: 'Todo el historial' },
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Exportador de Auditoría SG-SST"
      subtitle={`Paquete .zip listo para inspecciones de ARL o Ministerio de Trabajo · ${organizationName}`}
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleExport} className="space-y-4">
        <div>
          <span className="mb-2 inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-500">
            <Calendar className="h-3.5 w-3.5 text-ink-400" />
            Rango rápido
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {presets.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => applyPreset(item.id)}
                className={cn(
                  'press-sm rounded-[8px] border px-3 py-1.5 text-[11.5px] font-medium transition-[background-color,border-color,color] duration-150 ease-out-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-600/40',
                  preset === item.id
                    ? 'border-moss-600/30 bg-moss-50 text-moss-800'
                    : 'border-ink-900/12 bg-paper-50 text-ink-600 hover:border-ink-900/20 hover:bg-white hover:text-ink-900',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-700">
              Desde <span className="font-normal text-ink-400">(opcional)</span>
            </label>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPreset('custom');
              }}
              className="font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-700">
              Hasta <span className="font-normal text-ink-400">(opcional)</span>
            </label>
            <Input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPreset('custom');
              }}
              className="font-mono tabular-nums"
            />
          </div>
        </div>

        <div className="rounded-xl border border-ink-900/[0.08] bg-paper-100/60 p-3.5">
          <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-ink-800">
            <FolderArchive className="h-4 w-4 text-ink-400" />
            Estructura incluida en el paquete .zip
          </div>
          <ul className="space-y-1.5">
            {STRUCTURE_ITEMS.map((item) => (
              <li
                key={item.label}
                className="flex items-center gap-2 text-[11px]"
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] bg-ink-900/[0.05] text-ink-500">
                  <item.icon className="h-3 w-3" />
                </span>
                <span className="min-w-0 flex-1 truncate font-mono text-ink-700">
                  {item.label}
                </span>
                <span className="hidden shrink-0 text-[10px] text-ink-400 sm:inline">
                  {item.hint}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex items-start gap-2 rounded-[9px] border border-ink-900/[0.08] bg-paper-100/60 px-3 py-2.5 text-[11px] leading-relaxed text-ink-600">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-400" />
          <span>
            Cada acta incluye hash SHA-256 de trazabilidad, firma OTP y notas de
            cierre. El ZIP conserva la evidencia multimedia original.
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="flex enter-rise-fast items-start gap-2 rounded-[9px] border border-danger-500/20 bg-danger-50/70 px-3 py-2.5 text-xs text-danger-700"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 break-words [overflow-wrap:anywhere]">
              {error}
            </span>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 border-t border-ink-900/[0.08] pt-4">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={downloading}>
            {downloading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Empaquetando ZIP...
              </>
            ) : (
              <>
                <Download className="h-4 w-4" />
                Descargar auditoría (.zip)
              </>
            )}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
