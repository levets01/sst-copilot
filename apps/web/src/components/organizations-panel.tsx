'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Check,
  FileText,
  ImagePlus,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Users,
} from 'lucide-react';
import * as React from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { Tooltip } from '@/components/ui/tooltip';
import { api } from '@/lib/api';
import { cn, formatCount, formatNumber } from '@/lib/utils';
import type { ArlRiskLevel, Organization } from '@/types/sst';

interface OrganizationsPanelProps {
  organizations: Organization[];
  activeOrganizationId: string;
  onSelectOrganization: (id: string) => void;
}

const RISK_TONE: Record<
  ArlRiskLevel,
  'emerald' | 'sky' | 'amber' | 'orange' | 'red'
> = {
  I: 'emerald',
  II: 'sky',
  III: 'amber',
  IV: 'orange',
  V: 'red',
};

function OrganizationLogo({
  organizationId,
  hasLogo,
}: {
  organizationId: string;
  hasLogo: boolean;
}) {
  const [url, setUrl] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!hasLogo) {
      setUrl(null);
      return;
    }
    let objectUrl: string | null = null;
    let cancelled = false;
    api
      .fetchOrganizationLogo(organizationId)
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
  }, [organizationId, hasLogo]);

  if (url) {
    return (
      <img
        src={url}
        alt="Logo de la empresa"
        className="h-10 w-10 shrink-0 rounded-[9px] border border-ink-900/10 bg-white object-contain p-1"
      />
    );
  }

  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[9px] border border-ink-900/10 bg-paper-100 text-ink-500">
      <Building2 className="h-4 w-4" />
    </div>
  );
}

export function OrganizationsPanel({
  organizations,
  activeOrganizationId,
  onSelectOrganization,
}: OrganizationsPanelProps) {
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Organization | null>(null);
  const [name, setName] = React.useState('');
  const [nit, setNit] = React.useState('');
  const [economicActivity, setEconomicActivity] = React.useState('');
  const [arlName, setArlName] = React.useState('');
  const [riskLevel, setRiskLevel] = React.useState<ArlRiskLevel>('III');
  const [address, setAddress] = React.useState('');
  const [city, setCity] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [uploadingId, setUploadingId] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name,
        nit,
        economicActivity: economicActivity || undefined,
        arlName: arlName || undefined,
        riskLevel,
        address: address || undefined,
        city: city || undefined,
      };
      if (editing) {
        return api.updateOrganization(editing.id, payload);
      }
      return api.createOrganization(payload);
    },
    onSuccess: (org) => {
      if (!editing) {
        onSelectOrganization(org.id);
      }
      setModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['organizations'] });
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : 'Error guardando empresa');
    },
  });

  function openCreate() {
    setEditing(null);
    setName('');
    setNit('');
    setEconomicActivity('');
    setArlName('');
    setRiskLevel('III');
    setAddress('');
    setCity('');
    setError(null);
    setModalOpen(true);
  }

  function openEdit(org: Organization) {
    setEditing(org);
    setName(org.name);
    setNit(org.nit);
    setEconomicActivity(org.economicActivity ?? '');
    setArlName(org.arlName ?? '');
    setRiskLevel(org.riskLevel);
    setAddress(org.address ?? '');
    setCity(org.city ?? '');
    setError(null);
    setModalOpen(true);
  }

  async function handleLogoUpload(
    orgId: string,
    e: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingId(orgId);
    setNotice(null);
    try {
      await api.uploadOrganizationLogo(orgId, file);
      await queryClient.invalidateQueries({ queryKey: ['organizations'] });
      setNotice({
        tone: 'success',
        text: 'Logo actualizado. Se usará en el encabezado de las actas PDF.',
      });
      setTimeout(() => setNotice(null), 5000);
    } catch (err) {
      setNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'No se pudo cargar el logo',
      });
    } finally {
      setUploadingId(null);
    }
  }

  return (
    <div className="space-y-5">
      {notice && (
        <div
          className={cn(
            'flex enter-rise-fast items-center gap-2 rounded-[10px] border px-4 py-3 text-xs font-medium',
            notice.tone === 'success'
              ? 'border-moss-600/15 bg-moss-50/70 text-moss-800'
              : 'border-danger-500/20 bg-danger-50/70 text-danger-700',
          )}
        >
          {notice.tone === 'success' ? (
            <Check className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">
            {notice.text}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="press-sm rounded-[6px] text-xs opacity-70 transition-opacity duration-150 ease-out-strong hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-600/40"
            aria-label="Cerrar aviso"
          >
            Cerrar
          </button>
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-col gap-3 border-b border-ink-900/[0.08] sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <CardTitle>Empresas cliente administradas</CardTitle>
              <Badge
                tone="slate"
                className="font-mono tabular-nums"
                title={formatNumber(organizations.length)}
              >
                {formatCount(organizations.length)}
              </Badge>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-ink-500">
              Aislamiento estricto por empresa: trabajadores, actas PDF y
              auditorías independientes.
            </p>
          </div>
          <Button size="sm" variant="accent" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Nueva empresa
          </Button>
        </CardHeader>

        <CardContent className="p-5">
          {organizations.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-ink-900/15 bg-paper-100/50 px-6 py-14 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-ink-900/10 bg-paper-50 text-ink-400">
                <Building2 className="h-5 w-5" />
              </div>
              <p className="mt-4 text-sm font-medium text-ink-900">
                Aún no tienes empresas registradas
              </p>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-ink-500">
                Crea tu primera empresa cliente para habilitar la matriz EPP, la
                bandeja de evidencias y la generación de actas legales.
              </p>
              <Button
                size="sm"
                variant="accent"
                className="mt-5"
                onClick={openCreate}
              >
                <Plus className="h-4 w-4" />
                Registrar mi primera empresa
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {organizations.map((org) => {
                const isSelected = org.id === activeOrganizationId;
                const isUploading = uploadingId === org.id;
                return (
                  <div
                    key={org.id}
                    className={cn(
                      'relative flex flex-col rounded-xl border p-4 transition-[border-color,background-color] duration-200 ease-out-strong motion-reduce:transition-none',
                      isSelected
                        ? 'border-moss-600/35 bg-moss-50/30'
                        : 'border-ink-900/[0.09] bg-paper-50 hover:border-ink-900/20',
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <OrganizationLogo
                          organizationId={org.id}
                          hasLogo={Boolean(org.logoKey)}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h4
                              className="max-w-full truncate text-sm font-semibold tracking-[-0.01em] text-ink-900"
                              title={org.name}
                            >
                              {org.name}
                            </h4>
                            {isSelected && (
                              <Badge tone="emerald" dot>
                                Activa
                              </Badge>
                            )}
                          </div>
                          <p className="mt-0.5 break-words text-xs text-ink-500 [overflow-wrap:anywhere]">
                            NIT:{' '}
                            <span className="font-mono tabular-nums text-ink-700">
                              {org.nit}
                            </span>
                          </p>
                          {(org.arlName || org.city) && (
                            <p className="mt-1 flex flex-wrap items-center gap-1 break-words text-[11px] text-ink-400 [overflow-wrap:anywhere]">
                              {org.city && (
                                <span className="inline-flex items-center gap-0.5">
                                  <MapPin className="h-3 w-3 shrink-0" />
                                  {org.city}
                                </span>
                              )}
                              {org.city && org.arlName && (
                                <span className="text-ink-300">·</span>
                              )}
                              {org.arlName && <span>{org.arlName}</span>}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Badge tone={RISK_TONE[org.riskLevel]}>
                          Riesgo ARL {org.riskLevel}
                        </Badge>
                        <Tooltip content="Editar empresa" side="top">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => openEdit(org)}
                            aria-label="Editar empresa"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                        </Tooltip>
                      </div>
                    </div>

                    {org.economicActivity && (
                      <p
                        className="mt-3 line-clamp-1 break-words text-xs text-ink-500 [overflow-wrap:anywhere]"
                        title={org.economicActivity}
                      >
                        {org.economicActivity}
                      </p>
                    )}

                    <div className="mt-4 grid grid-cols-2 divide-x divide-ink-900/[0.07] border-y border-ink-900/[0.07] py-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Users className="h-4 w-4 shrink-0 text-ink-400" />
                        <div className="min-w-0">
                          <p
                            className="truncate font-mono text-sm font-semibold tabular-nums leading-none text-ink-900"
                            title={formatNumber(org._count?.workers ?? 0)}
                          >
                            {formatCount(org._count?.workers ?? 0)}
                          </p>
                          <p className="mt-1.5 text-[10.5px] text-ink-500">
                            Operarios
                          </p>
                        </div>
                      </div>
                      <div className="flex min-w-0 items-center gap-2.5 pl-3">
                        <FileText className="h-4 w-4 shrink-0 text-ink-400" />
                        <div className="min-w-0">
                          <p
                            className="truncate font-mono text-sm font-semibold tabular-nums leading-none text-ink-900"
                            title={formatNumber(org._count?.safetyReports ?? 0)}
                          >
                            {formatCount(org._count?.safetyReports ?? 0)}
                          </p>
                          <p className="mt-1.5 text-[10.5px] text-ink-500">
                            Actas emitidas
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                      <label
                        className={cn(
                          'press inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-ink-900/12 bg-paper-50 px-2.5 py-1.5 text-[11px] font-medium text-ink-700 transition-[border-color,background-color] duration-150 ease-out-strong hover:border-ink-900/20 hover:bg-white focus-within:ring-2 focus-within:ring-moss-600/40',
                          isUploading && 'pointer-events-none opacity-60',
                        )}
                      >
                        {isUploading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ImagePlus className="h-3.5 w-3.5" />
                        )}
                        {isUploading
                          ? 'Subiendo...'
                          : org.logoKey
                            ? 'Cambiar logo'
                            : 'Subir logo'}
                        <input
                          type="file"
                          accept="image/png,image/jpeg"
                          className="hidden"
                          onChange={(e) => handleLogoUpload(org.id, e)}
                        />
                      </label>
                      <Button
                        size="sm"
                        variant={isSelected ? 'outline' : 'default'}
                        className="hover-arrow"
                        onClick={() => onSelectOrganization(org.id)}
                      >
                        {isSelected ? 'Ver bandeja' : 'Seleccionar'}
                        <ArrowRight className="hover-arrow-icon h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar empresa' : 'Registrar empresa cliente'}
        subtitle="La razón social, NIT y logo aparecen en el encabezado oficial de cada acta PDF."
        maxWidthClass="max-w-xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            saveMutation.mutate();
          }}
          className="space-y-5"
        >
          <div>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-400">
              Identificación tributaria
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-700">
                  Razón social
                </label>
                <Input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Metalmecánica Los Andes S.A.S."
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-700">
                  NIT
                </label>
                <Input
                  required
                  value={nit}
                  onChange={(e) => setNit(e.target.value)}
                  placeholder="900456789-1"
                  className="font-mono tabular-nums"
                />
              </div>
            </div>
          </div>

          <div>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-400">
              Riesgo y ubicación
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-700">
                  ARL
                </label>
                <Input
                  value={arlName}
                  onChange={(e) => setArlName(e.target.value)}
                  placeholder="ARL Sura"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-700">
                  Nivel de Riesgo ARL
                </label>
                <Select
                  value={riskLevel}
                  onChange={(e) => setRiskLevel(e.target.value as ArlRiskLevel)}
                  className="h-9 text-sm"
                >
                  <option value="I">Clase I</option>
                  <option value="II">Clase II</option>
                  <option value="III">Clase III</option>
                  <option value="IV">Clase IV</option>
                  <option value="V">Clase V</option>
                </Select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-700">
                  Ciudad
                </label>
                <Input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Barranquilla"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-700">
                Actividad económica
              </label>
              <Input
                value={economicActivity}
                onChange={(e) => setEconomicActivity(e.target.value)}
                placeholder="Ej. Construcción de obras civiles"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-700">
                Dirección
              </label>
              <Input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Calle 45 # 18-32"
              />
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
                'Guardar empresa'
              )}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
