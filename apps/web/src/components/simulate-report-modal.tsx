'use client';

import {
  AlertCircle,
  FileAudio,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  Paperclip,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { Worker } from '@/types/sst';

interface SimulateReportModalProps {
  open: boolean;
  organizationId: string;
  workers: Worker[];
  onClose: () => void;
  onCreated: () => void;
}

const EXAMPLE_MESSAGES = [
  {
    label: 'Cable pelado',
    text: 'Jefe, en el piso 3 de la torre B hay un cable pelado cerca a un charco de agua y un ayudante está trabajando sin guantes.',
  },
  {
    label: 'Trabajo en alturas',
    text: 'Operario en andamio del segundo nivel sin arnés ni línea de vida, el piso está resbaloso por lluvia.',
  },
  {
    label: 'Casi accidente',
    text: 'Casi se cae una herramienta desde el techo del taller, no había señalización ni malla de protección.',
  },
];

export function SimulateReportModal({
  open,
  organizationId,
  workers,
  onClose,
  onCreated,
}: SimulateReportModalProps) {
  const activeWorkers = React.useMemo(
    () => workers.filter((w) => w.isActive),
    [workers],
  );
  const [workerId, setWorkerId] = React.useState('');
  const [text, setText] = React.useState('');
  const [file, setFile] = React.useState<File | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    const valid = activeWorkers.some((w) => w.id === workerId);
    if (!valid && activeWorkers.length > 0) {
      setWorkerId(activeWorkers[0].id);
    }
  }, [open, activeWorkers, workerId]);

  const selectedWorker = activeWorkers.find((w) => w.id === workerId);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!workerId) {
      setError('Debes seleccionar un trabajador activo.');
      return;
    }
    if (!text.trim() && !file) {
      setError('Escribe un mensaje o adjunta una foto/nota de voz.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await api.simulateReport(organizationId, {
        workerId,
        text: text.trim() || undefined,
        file,
      });
      setText('');
      setFile(null);
      onCreated();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Error simulando el reporte',
      );
    } finally {
      setSubmitting(false);
    }
  }

  const fileIsImage = file?.type.startsWith('image/');
  const fileIsAudio = file?.type.startsWith('audio/');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Simular mensaje de campo"
      subtitle="WhatsApp → IA → Acta PDF · Ejecuta el pipeline completo sin credenciales de Meta en local."
      maxWidthClass="max-w-3xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,1fr)_230px]">
          <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-700">
                Trabajador remitente
              </label>
              <Select
                value={workerId}
                onChange={(e) => setWorkerId(e.target.value)}
                required
                className="h-9 text-[13px]"
              >
                {activeWorkers.length === 0 ? (
                  <option value="">No hay trabajadores activos registrados</option>
                ) : (
                  activeWorkers.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.fullName} — {w.jobTitle} (+{w.phoneNumber})
                    </option>
                  ))
                )}
              </Select>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label className="block text-xs font-medium text-ink-700">
                  Mensaje de texto o descripción del trabajador
                </label>
                {text && (
                  <button
                    type="button"
                    onClick={() => setText('')}
                    className="press-sm rounded-[6px] px-1 py-0.5 text-[10px] font-medium text-ink-400 transition-colors duration-150 ease-out-strong hover:text-ink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-600/40"
                  >
                    Limpiar
                  </button>
                )}
              </div>
              <Textarea
                rows={4}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Ej. Jefe, en el piso 3 de la torre B hay un cable pelado cerca a un charco de agua y un ayudante está trabajando sin guantes."
              />
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-ink-400">
                  Ejemplos:
                </span>
                {EXAMPLE_MESSAGES.map((example) => (
                  <button
                    key={example.label}
                    type="button"
                    onClick={() => setText(example.text)}
                    className="press-sm rounded-[6px] border border-ink-900/10 bg-paper-100/70 px-2 py-0.5 text-[10.5px] font-medium text-ink-600 transition-[background-color,border-color,color] duration-150 ease-out-strong hover:border-moss-600/25 hover:bg-moss-50 hover:text-moss-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-600/40"
                  >
                    {example.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-700">
                Evidencia adjunta{' '}
                <span className="font-normal text-ink-400">(opcional)</span>
              </label>
              {file ? (
                <div className="flex enter-rise-fast items-center gap-3 rounded-[10px] border border-moss-600/20 bg-moss-50/60 px-3 py-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-paper-50 text-moss-700 ring-1 ring-inset ring-moss-600/15">
                    {fileIsImage ? (
                      <ImageIcon className="h-4 w-4" />
                    ) : fileIsAudio ? (
                      <FileAudio className="h-4 w-4" />
                    ) : (
                      <Paperclip className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p
                      className="truncate text-xs font-medium text-ink-800"
                      title={file.name}
                    >
                      {file.name}
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] tabular-nums text-ink-500">
                      {(file.size / 1024).toFixed(0)} KB ·{' '}
                      {fileIsImage
                        ? 'Imagen'
                        : fileIsAudio
                          ? 'Nota de voz'
                          : 'Archivo'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFile(null)}
                    className="press-sm rounded-[6px] p-1 text-ink-400 transition-colors duration-150 ease-out-strong hover:bg-paper-50 hover:text-ink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-600/40"
                    aria-label="Quitar archivo"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-[10px] border border-dashed border-ink-900/15 bg-paper-100/50 px-4 py-5 text-center transition-[background-color,border-color] duration-150 ease-out-strong hover:border-moss-600/35 hover:bg-moss-50/40 focus-within:ring-2 focus-within:ring-moss-600/40">
                  <Paperclip className="h-4 w-4 text-ink-400" />
                  <span className="mt-2 text-xs font-medium text-ink-600">
                    Adjuntar foto (JPG/PNG) o nota de voz (OGG/MP3)
                  </span>
                  <span className="mt-0.5 text-[10.5px] text-ink-400">
                    La IA analizará el contenido automáticamente
                  </span>
                  <input
                    type="file"
                    accept="image/*,audio/*"
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          </div>

          {/* Vista previa del mensaje, contenida en la paleta de marca */}
          <div className="hidden flex-col overflow-hidden rounded-xl border border-ink-900/10 bg-paper-100 md:flex">
            <div className="flex items-center gap-2 border-b border-ink-900/10 bg-moss-900 px-3 py-2.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-paper-50/10 text-paper-50">
                <MessageCircle className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-[11px] font-medium text-paper-50">
                  {selectedWorker?.fullName ?? 'Trabajador'}
                </p>
                <p className="truncate font-mono text-[9px] tabular-nums text-moss-200/70">
                  {selectedWorker
                    ? `+${selectedWorker.phoneNumber}`
                    : 'Sin remitente'}
                </p>
              </div>
            </div>
            <div className="flex flex-1 flex-col justify-end gap-2 p-3">
              <div className="ml-auto max-w-[95%] rounded-[10px] rounded-tr-[2px] border border-ink-900/[0.06] bg-paper-50 p-2.5">
                {file && (
                  <div className="mb-1.5 flex items-center gap-1.5 rounded-[6px] bg-paper-100 px-2 py-1.5 text-[10px] font-medium text-ink-600">
                    {fileIsImage ? (
                      <ImageIcon className="h-3.5 w-3.5" />
                    ) : (
                      <FileAudio className="h-3.5 w-3.5" />
                    )}
                    <span className="truncate">{file.name}</span>
                  </div>
                )}
                <p
                  className={cn(
                    'whitespace-pre-wrap break-words text-[11px] leading-relaxed [overflow-wrap:anywhere]',
                    text ? 'text-ink-800' : 'italic text-ink-400',
                  )}
                >
                  {text || 'Escribe el mensaje para ver la vista previa...'}
                </p>
                <p className="mt-1 text-right font-mono text-[9px] tabular-nums text-ink-400">
                  ahora
                </p>
              </div>
              <div className="flex items-center gap-1.5 rounded-[8px] border border-ink-900/[0.06] bg-paper-50/70 px-2.5 py-1.5 text-[10px] text-ink-500">
                <Sparkles className="h-3 w-3 text-moss-700" />
                Se procesará con IA y generará acta
              </div>
            </div>
          </div>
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

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-900/[0.08] pt-4">
          <p className="text-[11px] text-ink-400">
            Se creará una evidencia real en la bandeja de la empresa activa.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="accent"
              disabled={submitting || activeWorkers.length === 0}
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Encolando...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Enviar al pipeline IA
                </>
              )}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
