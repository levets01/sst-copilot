'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
} from '@tanstack/react-table';
import {
  AlertCircle,
  ArrowUpDown,
  Check,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import * as React from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip } from '@/components/ui/tooltip';
import { api } from '@/lib/api';
import {
  cn,
  EPP_STATUS_META,
  EPP_STATUS_TONE,
  formatColombiaShortDate,
  formatCount,
  formatNumber,
  getInitials,
} from '@/lib/utils';
import type { EppComplianceStatus, Worker } from '@/types/sst';

interface WorkersPanelProps {
  organizationId: string;
  workers: Worker[];
  isLoading?: boolean;
}

export function WorkersPanel({
  organizationId,
  workers,
  isLoading = false,
}: WorkersPanelProps) {
  const queryClient = useQueryClient();
  const [search, setSearch] = React.useState('');
  const [eppFilter, setEppFilter] = React.useState('');
  const [sorting, setSorting] = React.useState<SortingState>([]);

  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Worker | null>(null);
  const [fullName, setFullName] = React.useState('');
  const [documentNumber, setDocumentNumber] = React.useState('');
  const [phoneNumber, setPhoneNumber] = React.useState('');
  const [jobTitle, setJobTitle] = React.useState('');
  const [area, setArea] = React.useState('');
  const [eppStatus, setEppStatus] =
    React.useState<EppComplianceStatus>('PENDING');
  const [eppNotes, setEppNotes] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);

  const [reminderNotice, setReminderNotice] = React.useState<{
    text: string;
    tone: 'success' | 'error';
  } | null>(null);
  const [sendingWorkerId, setSendingWorkerId] = React.useState<string | null>(
    null,
  );

  const summary = React.useMemo(
    () => ({
      total: workers.length,
      active: workers.filter((w) => w.isActive).length,
      upToDate: workers.filter((w) => w.eppStatus === 'UP_TO_DATE').length,
      pending: workers.filter((w) => w.eppStatus === 'PENDING').length,
      expired: workers.filter((w) => w.eppStatus === 'EXPIRED').length,
    }),
    [workers],
  );

  const filteredWorkers = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return workers.filter((w) => {
      if (eppFilter && w.eppStatus !== eppFilter) return false;
      if (!q) return true;
      return (
        w.fullName.toLowerCase().includes(q) ||
        w.documentNumber.toLowerCase().includes(q) ||
        w.phoneNumber.includes(q) ||
        w.jobTitle.toLowerCase().includes(q) ||
        (w.area ?? '').toLowerCase().includes(q)
      );
    });
  }, [workers, search, eppFilter]);

  const hasActiveFilters = Boolean(search || eppFilter);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        fullName,
        documentNumber,
        phoneNumber,
        jobTitle,
        area: area || undefined,
        eppStatus,
        eppNotes: eppNotes || undefined,
        ...(eppStatus === 'UP_TO_DATE'
          ? { eppLastDeliveredAt: new Date().toISOString() }
          : {}),
      };
      if (editing) {
        return api.updateWorker(organizationId, editing.id, payload);
      }
      return api.createWorker(organizationId, payload);
    },
    onSuccess: () => {
      setModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['workers', organizationId] });
      queryClient.invalidateQueries({ queryKey: ['organizations'] });
    },
    onError: (err) => {
      setError(
        err instanceof Error ? err.message : 'Error guardando trabajador',
      );
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: (worker: Worker) =>
      api.updateWorker(organizationId, worker.id, {
        isActive: !worker.isActive,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workers', organizationId] });
    },
  });

  const reminderMutation = useMutation({
    mutationFn: (worker: Worker) => {
      setSendingWorkerId(worker.id);
      return api.sendWorkerWhatsappReminder(organizationId, worker.id);
    },
    onSuccess: (res) => {
      setSendingWorkerId(null);
      setReminderNotice({
        tone: 'success',
        text: `Recordatorio WhatsApp enviado a ${res.worker.fullName} (+${res.worker.phoneNumber}).`,
      });
      queryClient.invalidateQueries({ queryKey: ['workers', organizationId] });
      setTimeout(() => setReminderNotice(null), 5000);
    },
    onError: (err) => {
      setSendingWorkerId(null);
      setReminderNotice({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo enviar el recordatorio',
      });
    },
  });

  function openCreate() {
    setEditing(null);
    setFullName('');
    setDocumentNumber('');
    setPhoneNumber('');
    setJobTitle('');
    setArea('');
    setEppStatus('PENDING');
    setEppNotes('');
    setError(null);
    setModalOpen(true);
  }

  function openEdit(worker: Worker) {
    setEditing(worker);
    setFullName(worker.fullName);
    setDocumentNumber(worker.documentNumber);
    setPhoneNumber(worker.phoneNumber);
    setJobTitle(worker.jobTitle);
    setArea(worker.area ?? '');
    setEppStatus(worker.eppStatus);
    setEppNotes(worker.eppNotes ?? '');
    setError(null);
    setModalOpen(true);
  }

  const columns = React.useMemo<ColumnDef<Worker>[]>(
    () => [
      {
        accessorKey: 'fullName',
        header: ({ column }) => (
          <button
            type="button"
            onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
            className="inline-flex items-center gap-1 rounded transition-colors hover:text-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-600/40"
          >
            Operario
            <ArrowUpDown className="h-3 w-3" />
          </button>
        ),
        cell: ({ row }) => (
          <div className="flex max-w-[260px] items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink-900/[0.05] text-[11px] font-semibold text-ink-600 ring-1 ring-inset ring-ink-900/[0.06]">
              {getInitials(row.original.fullName)}
            </div>
            <div className="min-w-0">
              <p
                className="truncate font-medium text-ink-900"
                title={row.original.fullName}
              >
                {row.original.fullName}
              </p>
              <p className="truncate text-xs text-ink-500">
                {row.original.jobTitle}
                {row.original.area ? ` · ${row.original.area}` : ''}
              </p>
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'documentNumber',
        header: 'Cédula',
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums text-ink-600">
            {row.original.documentNumber}
          </span>
        ),
      },
      {
        accessorKey: 'phoneNumber',
        header: 'WhatsApp',
        cell: ({ row }) => (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-xs tabular-nums text-ink-600">
            <MessageCircle className="h-3.5 w-3.5 text-moss-700" />
            +{row.original.phoneNumber}
          </span>
        ),
      },
      {
        accessorKey: 'eppStatus',
        header: 'Matriz EPP',
        cell: ({ row }) => (
          <div className="space-y-1">
            <Badge tone={EPP_STATUS_TONE[row.original.eppStatus]} dot>
              {EPP_STATUS_META[row.original.eppStatus].label}
            </Badge>
            {row.original.eppLastDeliveredAt && (
              <p className="font-mono text-[10px] tabular-nums text-ink-400">
                Últ. entrega:{' '}
                {formatColombiaShortDate(row.original.eppLastDeliveredAt)}
              </p>
            )}
          </div>
        ),
      },
      {
        accessorKey: 'isActive',
        header: 'Estado',
        cell: ({ row }) => (
          <Badge tone={row.original.isActive ? 'emerald' : 'slate'} dot>
            {row.original.isActive ? 'Activo' : 'Inactivo'}
          </Badge>
        ),
      },
      {
        id: 'actions',
        header: () => <div className="text-right">Acciones</div>,
        cell: ({ row }) => {
          const worker = row.original;
          const isSending = sendingWorkerId === worker.id;
          return (
            <div className="flex items-center justify-end gap-1">
              <Tooltip
                content="Enviar recordatorio SG-SST / EPP por WhatsApp"
                side="top"
              >
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!worker.isActive || isSending}
                  onClick={() => reminderMutation.mutate(worker)}
                  aria-label={
                    isSending
                      ? 'Enviando recordatorio'
                      : 'Enviar recordatorio SG-SST / EPP por WhatsApp'
                  }
                >
                  {isSending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-moss-700" />
                  ) : (
                    <MessageCircle className="h-3.5 w-3.5 text-moss-700" />
                  )}
                  <span className="hidden 2xl:inline">
                    {isSending ? 'Enviando...' : 'Recordatorio'}
                  </span>
                </Button>
              </Tooltip>
              <Tooltip content="Editar operario y EPP" side="top">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => openEdit(worker)}
                  aria-label="Editar operario y EPP"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
              </Tooltip>
              <Tooltip
                content={worker.isActive ? 'Desactivar operario' : 'Activar operario'}
                side="top"
              >
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => toggleActiveMutation.mutate(worker)}
                  aria-label={
                    worker.isActive ? 'Desactivar operario' : 'Activar operario'
                  }
                >
                  {worker.isActive ? (
                    <UserX className="h-3.5 w-3.5 text-danger-500" />
                  ) : (
                    <UserCheck className="h-3.5 w-3.5 text-moss-700" />
                  )}
                </Button>
              </Tooltip>
            </div>
          );
        },
      },
    ],
    [sendingWorkerId],
  );

  const table = useReactTable({
    data: filteredWorkers,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const summaryItems = [
    {
      label: 'Operarios',
      value: summary.total,
      hint: isLoading
        ? 'Cargando directorio…'
        : `${formatNumber(summary.active)} activos en campo`,
      dot: 'bg-ink-400',
      className: 'border-b border-r border-ink-900/[0.07] p-4 lg:border-b-0',
    },
    {
      label: 'Dotación al día',
      value: summary.upToDate,
      hint: 'EPP vigente y entregado',
      dot: 'bg-moss-500',
      className:
        'border-b border-ink-900/[0.07] p-4 lg:border-b-0 lg:border-r',
    },
    {
      label: 'Pendientes',
      value: summary.pending,
      hint: 'Entrega de EPP por realizar',
      dot: 'bg-clay-500',
      className: 'border-r border-ink-900/[0.07] p-4',
    },
    {
      label: 'Renovación vencida',
      value: summary.expired,
      hint: 'Requieren reposición inmediata',
      dot: 'bg-danger-500',
      className: 'p-4',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Resumen EPP: una sola superficie con divisores */}
      <section
        aria-label="Resumen de operarios y EPP"
        className="grid grid-cols-2 overflow-hidden rounded-xl border border-ink-900/[0.09] bg-paper-50 lg:grid-cols-4"
      >
        {summaryItems.map((item) => (
          <div key={item.label} className={cn('min-w-0', item.className)}>
            <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ink-500">
              <span className={cn('h-1.5 w-1.5 rounded-full', item.dot)} />
              {item.label}
            </p>
            <div className="mt-2.5 flex h-8 items-center">
              {isLoading ? (
                <Skeleton className="h-6 w-12" />
              ) : (
                <p
                  className="truncate text-[26px] font-semibold leading-none tabular-nums tracking-[-0.03em] text-ink-900"
                  title={formatNumber(item.value)}
                >
                  {formatCount(item.value)}
                </p>
              )}
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-ink-500">
              {item.hint}
            </p>
          </div>
        ))}
      </section>

      <Card>
        <CardHeader className="flex flex-col gap-4 border-b border-ink-900/[0.08]">
          <div>
            <CardTitle>Directorio de Operarios y Matriz EPP</CardTitle>
            <p className="mt-1 text-xs leading-relaxed text-ink-500">
              Control de dotación EPP, números WhatsApp habilitados y
              recordatorios directos a campo.
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Buscar operarios"
                placeholder="Buscar por cédula, nombre, cargo o área..."
                className="w-full pl-9 pr-8"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="press-sm absolute right-2 top-1/2 -translate-y-1/2 rounded-[6px] p-1 text-ink-400 transition-colors duration-150 ease-out-strong hover:bg-ink-900/[0.06] hover:text-ink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-600/40"
                  aria-label="Limpiar búsqueda"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <Select
              value={eppFilter}
              onChange={(e) => setEppFilter(e.target.value)}
              aria-label="Filtrar por estado EPP"
              className="w-full sm:w-auto sm:min-w-[180px]"
            >
              <option value="">Todos los estados EPP</option>
              <option value="UP_TO_DATE">Dotación al día</option>
              <option value="PENDING">Pendiente entrega</option>
              <option value="EXPIRED">Renovación vencida</option>
            </Select>
            <Button
              size="sm"
              variant="accent"
              onClick={openCreate}
              className="sm:shrink-0"
            >
              <Plus className="h-4 w-4" />
              Nuevo operario
            </Button>
          </div>
        </CardHeader>

        {reminderNotice && (
          <div
            className={cn(
              'flex enter-rise-fast items-center gap-2 border-b px-5 py-2.5 text-xs font-medium',
              reminderNotice.tone === 'success'
                ? 'border-moss-600/15 bg-moss-50/70 text-moss-800'
                : 'border-danger-500/20 bg-danger-50/70 text-danger-700',
            )}
          >
            {reminderNotice.tone === 'success' ? (
              <Check className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">
              {reminderNotice.text}
            </span>
            <button
              type="button"
              onClick={() => setReminderNotice(null)}
              className="press-sm rounded-[6px] p-0.5 opacity-70 transition-opacity duration-150 ease-out-strong hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-600/40"
              aria-label="Cerrar aviso"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-ink-900/[0.08] bg-paper-100/60 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-500">
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id}>
                    {headerGroup.headers.map((header) => (
                      <th key={header.id} className="px-5 py-3 font-semibold">
                        {header.isPlaceholder
                          ? null
                          : flexRender(
                              header.column.columnDef.header,
                              header.getContext(),
                            )}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y divide-ink-900/[0.06]">
                {isLoading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i}>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <Skeleton className="h-9 w-9 rounded-full" />
                          <div className="space-y-1.5">
                            <Skeleton className="h-4 w-36" />
                            <Skeleton className="h-3 w-24" />
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <Skeleton className="h-4 w-20" />
                      </td>
                      <td className="px-5 py-4">
                        <Skeleton className="h-4 w-28" />
                      </td>
                      <td className="px-5 py-4">
                        <Skeleton className="h-4 w-28 rounded-[5px]" />
                      </td>
                      <td className="px-5 py-4">
                        <Skeleton className="h-4 w-16 rounded-[5px]" />
                      </td>
                      <td className="px-5 py-4">
                        <Skeleton className="ml-auto h-8 w-32" />
                      </td>
                    </tr>
                  ))
                ) : table.getRowModel().rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-14 text-center">
                      <div className="mx-auto flex max-w-sm flex-col items-center">
                        <div className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-ink-900/10 bg-paper-100 text-ink-400">
                          <Users className="h-5 w-5" />
                        </div>
                        <p className="mt-3 break-words text-sm font-medium text-ink-900 [overflow-wrap:anywhere]">
                          {hasActiveFilters
                            ? 'Sin operarios que coincidan con el filtro'
                            : 'Aún no hay operarios registrados'}
                        </p>
                        <p className="mt-1 max-w-sm text-xs leading-relaxed text-ink-500">
                          {hasActiveFilters
                            ? 'Prueba con otro término de búsqueda o cambia el filtro de EPP.'
                            : 'Registra tu primer operario para habilitar el número WhatsApp y gestionar su matriz EPP.'}
                        </p>
                        <div className="mt-4 flex gap-2">
                          {hasActiveFilters ? (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setSearch('');
                                setEppFilter('');
                              }}
                            >
                              <X className="h-3.5 w-3.5" />
                              Limpiar filtros
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="accent"
                              onClick={openCreate}
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Registrar operario
                            </Button>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : (
                  table.getRowModel().rows.map((row) => (
                    <tr
                      key={row.id}
                      className="transition-colors duration-150 ease-out-strong hover:bg-paper-100/60"
                    >
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="px-5 py-3.5 align-middle">
                          {flexRender(
                            cell.column.columnDef.cell,
                            cell.getContext(),
                          )}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editing
            ? 'Editar operario y matriz EPP'
            : 'Registrar operario en directorio'
        }
        subtitle="Habilita el número WhatsApp para reportes en campo y controla su estado de dotación EPP."
        maxWidthClass="max-w-xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            saveMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-700">
                Nombre completo
              </label>
              <Input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Carlos Andrés Martínez"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-700">
                Cédula de ciudadanía
              </label>
              <Input
                required
                value={documentNumber}
                onChange={(e) => setDocumentNumber(e.target.value)}
                placeholder="1014258963"
                className="font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-700">
                Celular WhatsApp
              </label>
              <Input
                required
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="3001112233 o 573001112233"
                className="font-mono tabular-nums"
              />
              <p className="mt-1.5 text-[10.5px] leading-relaxed text-ink-400">
                Se normaliza automáticamente con indicativo Colombia 57.
              </p>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-700">
                Cargo
              </label>
              <Input
                required
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder="Soldador / Maestro de obra"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-700">
                Área o frente
              </label>
              <Input
                value={area}
                onChange={(e) => setArea(e.target.value)}
                placeholder="Taller de Soldadura"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-700">
                Estado Matriz EPP
              </label>
              <Select
                value={eppStatus}
                onChange={(e) =>
                  setEppStatus(e.target.value as EppComplianceStatus)
                }
                className="h-9 text-sm"
              >
                <option value="UP_TO_DATE">Dotación al día</option>
                <option value="PENDING">Pendiente entrega</option>
                <option value="EXPIRED">Renovación vencida</option>
              </Select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-700">
              Elementos asignados / observaciones EPP
            </label>
            <Textarea
              rows={2}
              value={eppNotes}
              onChange={(e) => setEppNotes(e.target.value)}
              placeholder="Ej. Casco tipo II, guantes carnaza, botas dieléctricas"
              className="min-h-[72px]"
            />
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
            <Button
              type="button"
              variant="outline"
              onClick={() => setModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Guardando...
                </>
              ) : editing ? (
                'Guardar cambios'
              ) : (
                'Guardar operario'
              )}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
