'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MotionConfig, motion } from 'framer-motion';
import {
  Archive,
  Building2,
  ChevronDown,
  FolderArchive,
  Inbox,
  LogOut,
  Menu,
  MessageSquarePlus,
  Plus,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import * as React from 'react';
import { Toaster, toast } from 'sonner';
import { AuditExportModal } from '@/components/audit-export-modal';
import { OrganizationsPanel } from '@/components/organizations-panel';
import {
  HIGH_CRITICAL_RISK_VALUE,
  MobileInboxSwitcher,
  ReportsHistoryPanel,
  ReportsInboxView,
  type MobileInboxView,
} from '@/components/reports-inbox-view';
import { SimulateReportModal } from '@/components/simulate-report-modal';
import { OrgSwitcher } from '@/components/ui/org-switcher';
import { Tooltip } from '@/components/ui/tooltip';
import { WorkersPanel } from '@/components/workers-panel';
import { api } from '@/lib/api';
import { cn, formatCount, formatNumber, getInitials } from '@/lib/utils';
import type { Organization, SafetyReport, User } from '@/types/sst';

interface DashboardShellProps {
  user: User;
  initialOrganizations: Organization[];
  onLogout: () => void;
}

type ActiveTab = 'inbox' | 'workers' | 'organizations';

const API_RISK_LEVELS = new Set(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);

function getShortOrganizationName(name?: string): string {
  const trimmed = name?.trim() ?? '';
  if (!trimmed) return 'Copiloto SG-SST';
  const short = trimmed
    .replace(/\s+(S\.A\.S\.?|S\.A\.?|LTDA\.?|SAS)\b.*$/i, '')
    .trim();
  return short || trimmed;
}

export function DashboardShell({
  user,
  initialOrganizations,
  onLogout,
}: DashboardShellProps) {
  const queryClient = useQueryClient();
  const [activeOrgId, setActiveOrgId] = React.useState<string>(
    initialOrganizations[0]?.id ?? '',
  );
  const [activeTab, setActiveTab] = React.useState<ActiveTab>('inbox');
  const [mobileInboxView, setMobileInboxView] =
    React.useState<MobileInboxView>('summary');
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false);
  const [toolsOpen, setToolsOpen] = React.useState(false);

  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');
  const [riskFilter, setRiskFilter] = React.useState('');
  const [selectedReport, setSelectedReport] =
    React.useState<SafetyReport | null>(null);
  const [simulateOpen, setSimulateOpen] = React.useState(false);
  const [exportOpen, setExportOpen] = React.useState(false);

  const organizationsQuery = useQuery({
    queryKey: ['organizations'],
    queryFn: api.listOrganizations,
    initialData: initialOrganizations,
  });

  const organizations = organizationsQuery.data ?? [];

  React.useEffect(() => {
    if (!activeOrgId && organizations.length > 0) {
      setActiveOrgId(organizations[0].id);
    }
  }, [activeOrgId, organizations]);

  React.useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileNavOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileNavOpen]);

  // Bloquea el scroll de fondo sin salto de layout (scrollbar-gutter estable).
  React.useEffect(() => {
    if (!mobileNavOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileNavOpen]);

  const apiRiskLevel = API_RISK_LEVELS.has(riskFilter)
    ? riskFilter
    : undefined;

  const reportsQuery = useQuery({
    queryKey: ['reports', activeOrgId, { statusFilter, riskFilter, search }],
    queryFn: () =>
      api.listReports(activeOrgId, {
        managementStatus: statusFilter || undefined,
        riskLevel: apiRiskLevel,
        search: search || undefined,
      }),
    enabled: Boolean(activeOrgId),
    // Real-time sync with incoming WhatsApp webhooks (faster while items are processing)
    refetchInterval: (query) => {
      const data = query.state.data;
      const hasPending = data?.some(
        (r) =>
          r.processingStatus === 'PENDING' ||
          r.processingStatus === 'PROCESSING',
      );
      return hasPending ? 2500 : 12000;
    },
  });

  // Serie completa para analítica y prioridades, independiente de los filtros de la bandeja.
  const analyticsReportsQuery = useQuery({
    queryKey: ['reports', activeOrgId, 'analytics'],
    queryFn: () => api.listReports(activeOrgId),
    enabled: Boolean(activeOrgId),
    refetchInterval: (query) => {
      const data = query.state.data;
      const hasPending = data?.some(
        (r) =>
          r.processingStatus === 'PENDING' ||
          r.processingStatus === 'PROCESSING',
      );
      return hasPending ? 2500 : 12000;
    },
  });

  const statsQuery = useQuery({
    queryKey: ['stats', activeOrgId],
    queryFn: () => api.getReportStats(activeOrgId),
    enabled: Boolean(activeOrgId),
    refetchInterval: 12000,
  });

  const workersQuery = useQuery({
    queryKey: ['workers', activeOrgId],
    queryFn: () => api.listWorkers(activeOrgId),
    enabled: Boolean(activeOrgId),
  });

  const reports = React.useMemo(() => {
    const source = reportsQuery.data ?? [];
    if (riskFilter !== HIGH_CRITICAL_RISK_VALUE) return source;
    const matchesRisk = (r: SafetyReport) =>
      r.riskLevel === 'HIGH' || r.riskLevel === 'CRITICAL';
    if (statusFilter) return source.filter(matchesRisk);
    return source.filter(
      (r) => matchesRisk(r) && r.managementStatus !== 'CLOSED',
    );
  }, [reportsQuery.data, riskFilter, statusFilter]);

  const analyticsReports = analyticsReportsQuery.data ?? [];
  const stats = statsQuery.data ?? {
    total: 0,
    open: 0,
    inProgress: 0,
    closed: 0,
    highOrCriticalOpen: 0,
  };
  const workers = workersQuery.data ?? [];

  const activeOrg = organizations.find((o) => o.id === activeOrgId);
  const statsLoading = statsQuery.isLoading;

  function refreshAllTenantQueries() {
    queryClient.invalidateQueries({ queryKey: ['reports', activeOrgId] });
    queryClient.invalidateQueries({ queryKey: ['stats', activeOrgId] });
    queryClient.invalidateQueries({ queryKey: ['workers', activeOrgId] });
  }

  async function handleManualRefresh() {
    const toastId = toast.loading('Sincronizando evidencias...');
    try {
      await Promise.all([
        reportsQuery.refetch(),
        analyticsReportsQuery.refetch(),
        statsQuery.refetch(),
        workersQuery.refetch(),
      ]);
      toast.success('Evidencias sincronizadas', {
        id: toastId,
        description: `${formatNumber(
          analyticsReportsQuery.data?.length ?? 0,
        )} reportes actualizados.`,
      });
    } catch {
      toast.error('No se pudo sincronizar', {
        id: toastId,
        description: 'Verifica la conexión e intenta de nuevo.',
      });
    }
  }

  function selectTab(tab: ActiveTab) {
    setActiveTab(tab);
    setMobileNavOpen(false);
  }

  function handleOrgChange(orgId: string) {
    setSelectedReport(null);
    setActiveOrgId(orgId);
    setSearch('');
    setStatusFilter('');
    setRiskFilter('');
    setMobileInboxView('summary');
  }

  function handleSelectReport(report: SafetyReport) {
    setSelectedReport(report);
    setActiveTab('inbox');
    setMobileNavOpen(false);
  }

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count: number;
  }> = [
    {
      id: 'inbox',
      label: 'Bandeja de Evidencias',
      icon: Inbox,
      count: stats.total,
    },
    {
      id: 'workers',
      label: 'Operarios y Matriz EPP',
      icon: Users,
      count: workers.length,
    },
    {
      id: 'organizations',
      label: 'Empresas cliente',
      icon: Building2,
      count: organizations.length,
    },
  ];

  const isMobileEvidenceView =
    activeTab === 'inbox' && !selectedReport && mobileInboxView === 'evidence';
  const shortOrganizationName = getShortOrganizationName(activeOrg?.name);

  function openExport() {
    setExportOpen(true);
    setMobileNavOpen(false);
  }

  function openSimulate() {
    setSimulateOpen(true);
    setMobileNavOpen(false);
  }

  function handleDashboardFilterChange(
    setter: (value: string) => void,
    value: string,
  ) {
    setter(value);
    if (value) setMobileInboxView('evidence');
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="glass-ambient-bg flex h-[100dvh] min-h-[100dvh] flex-col gap-0 overflow-hidden rounded-none p-0 text-[#202f36] lg:h-[100dvh] lg:flex-row lg:gap-3 lg:rounded-3xl lg:p-4">
        {/* Header móvil dedicado (< lg) */}
        {!selectedReport && (
          <header className="glass-mobile-header sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-2 px-4 lg:hidden">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Abrir menú"
              className="glass-pill press-sm inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#446574] ui-soft hover:bg-white/80 hover:text-[#202f36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/40 active:scale-[0.99] motion-reduce:transform-none"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0 flex-1">
              <p
                className="truncate text-[13px] font-semibold leading-tight tracking-[-0.01em] text-[#202f36]"
                title={activeOrg?.name ?? 'Copiloto SG-SST'}
              >
                {shortOrganizationName}
              </p>
              <p className="truncate text-[10px] leading-tight text-[#527c8e]">
                Empresa activa
              </p>
            </div>
            {activeOrg && (
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={openExport}
                  aria-label="Exportar auditoría"
                  className="glass-pill press inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[11.5px] font-medium text-[#344852] ui-soft hover:bg-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/40 active:scale-[0.99] motion-reduce:transform-none"
                >
                  <FolderArchive className="h-3.5 w-3.5 text-[#6798aa]" />
                  Exportar
                </button>
                <button
                  type="button"
                  onClick={openSimulate}
                  aria-label="Simular reporte WhatsApp"
                  title="Simular reporte WhatsApp"
                  className="press inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#202f36] text-white shadow-[0_8px_20px_-10px_rgba(32,47,54,0.7)] ui-soft hover:bg-[#344852] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/50 active:scale-[0.99] motion-reduce:transform-none"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            )}
          </header>
        )}

        {/* Switcher móvil Resumen / Evidencias (< lg) */}
        {activeOrg && activeTab === 'inbox' && !selectedReport && (
          <MobileInboxSwitcher
            activeView={mobileInboxView}
            onViewChange={setMobileInboxView}
            evidenceCount={reports.length}
          />
        )}

        {/* Backdrop móvil */}
        <div
          aria-hidden={!mobileNavOpen}
          className={cn(
            'fixed inset-0 z-40 bg-[#202f36]/25 backdrop-blur-[2px] transition-opacity duration-200 ease-out-strong lg:hidden',
            mobileNavOpen ? 'opacity-100' : 'pointer-events-none opacity-0',
          )}
          onClick={() => setMobileNavOpen(false)}
          role="presentation"
        />

        {/* Columna 1: sidebar flotante */}
        <aside
          className={cn(
            'drawer-panel glass-panel fixed inset-y-0 left-0 z-50 flex h-[100dvh] w-[268px] max-w-[84vw] shrink-0 flex-col overflow-hidden rounded-none border-0 border-r border-white/70 shadow-[0_24px_64px_-24px_rgba(32,47,54,0.38)] lg:static lg:z-auto lg:h-full lg:w-[235px] lg:max-w-none lg:translate-x-0 lg:rounded-3xl lg:border lg:shadow-[0_8px_32px_rgba(32,47,54,0.07),inset_0_1px_0_rgba(255,255,255,0.9)]',
            mobileNavOpen ? 'translate-x-0' : '-translate-x-full',
          )}
        >
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-4 pt-4">
            {/* Marca */}
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#344852] text-white shadow-[0_6px_16px_-8px_rgba(32,47,54,0.7),inset_0_1px_0_rgba(255,255,255,0.25)]">
                  <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
                </div>
                <span className="truncate text-[13px] font-semibold tracking-[-0.015em] text-[#202f36]">
                  Copiloto SG-SST
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Cerrar menú"
                className="press-sm inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#527c8e] ui-soft hover:bg-white/60 hover:text-[#202f36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/40 active:scale-[0.99] motion-reduce:transform-none lg:hidden"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Selector de empresa en píldora glass */}
            {organizations.length > 0 && (
              <div className="mt-4">
                <OrgSwitcher
                  organizations={organizations}
                  activeOrgId={activeOrgId}
                  onSelect={handleOrgChange}
                />
              </div>
            )}

            {/* Navegación principal con cápsula animada */}
            <nav aria-label="Navegación principal" className="mt-4 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectTab(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={cn(
                      'press-sm relative flex w-full items-center gap-2.5 rounded-full px-3 py-2 text-left text-[12px] ui-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/40 active:scale-[0.99] motion-reduce:transform-none',
                      isActive
                        ? 'font-medium text-[#202f36]'
                        : 'text-[#527c8e] hover:bg-white/45 hover:text-[#202f36]',
                    )}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="sidebar-active-pill"
                        className="absolute inset-0 rounded-full bg-white/85 shadow-[0_6px_18px_-10px_rgba(32,47,54,0.35),inset_0_1px_0_rgba(255,255,255,0.95)] ring-1 ring-white/80"
                        transition={{
                          type: 'spring',
                          stiffness: 430,
                          damping: 36,
                          mass: 0.7,
                        }}
                      />
                    )}
                    <span className="relative z-10 flex min-w-0 flex-1 items-center gap-2.5">
                      <Icon
                        className={cn(
                          'h-4 w-4 shrink-0',
                          isActive ? 'text-[#344852]' : 'text-[#6f93a2]',
                        )}
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {item.label}
                      </span>
                      <span
                        title={formatNumber(item.count)}
                        className={cn(
                          'shrink-0 font-mono text-[10.5px] tabular-nums',
                          isActive ? 'text-[#446574]' : 'text-[#6f93a2]',
                        )}
                      >
                        {formatCount(item.count)}
                      </span>
                    </span>
                  </button>
                );
              })}
            </nav>

            {/* Herramientas colapsables */}
            <section className="mt-4 border-t border-white/60 pt-3">
              <button
                type="button"
                onClick={() => setToolsOpen((open) => !open)}
                aria-expanded={toolsOpen}
                aria-controls="sidebar-tools"
                className="press-sm flex w-full items-center justify-between gap-2 rounded-full px-3 py-2 text-[11.5px] font-medium text-[#527c8e] ui-soft hover:bg-white/45 hover:text-[#202f36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/40 active:scale-[0.99] motion-reduce:transform-none"
              >
                <span>Herramientas</span>
                <ChevronDown
                  className={cn(
                    'h-3.5 w-3.5 text-[#6f93a2] transition-transform duration-[180ms] ease-out-strong motion-reduce:transition-none',
                    toolsOpen && 'rotate-180',
                  )}
                />
              </button>
              <div
                id="sidebar-tools"
                aria-hidden={!toolsOpen}
                className={cn(
                  'grid transition-[grid-template-rows,opacity] duration-[180ms] ease-out-strong',
                  toolsOpen
                    ? 'grid-rows-[1fr] opacity-100'
                    : 'pointer-events-none grid-rows-[0fr] opacity-0',
                )}
              >
                <div className="overflow-hidden">
                  <div className="space-y-0.5 pt-1">
                    <button
                      type="button"
                      onClick={openExport}
                      tabIndex={toolsOpen ? 0 : -1}
                      className="press-sm flex w-full items-center gap-2.5 rounded-full px-3 py-2 text-left text-[11.5px] text-[#527c8e] ui-soft hover:bg-white/50 hover:text-[#202f36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/40 active:scale-[0.99] motion-reduce:transform-none"
                    >
                      <Archive className="h-3.5 w-3.5 shrink-0 text-[#6f93a2]" />
                      <span className="min-w-0 flex-1 truncate">
                        Exportar ZIP
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={openSimulate}
                      tabIndex={toolsOpen ? 0 : -1}
                      className="press-sm flex w-full items-center gap-2.5 rounded-full px-3 py-2 text-left text-[11.5px] text-[#527c8e] ui-soft hover:bg-white/50 hover:text-[#202f36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/40 active:scale-[0.99] motion-reduce:transform-none"
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5 shrink-0 text-[#6f93a2]" />
                      <span className="min-w-0 flex-1 truncate">
                        Simular WhatsApp
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Perfil compacto fijado abajo */}
            <div className="mt-auto pt-4">
              <div className="glass-card flex items-center gap-2.5 rounded-2xl p-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/70 text-[11px] font-semibold text-[#344852] ring-1 ring-inset ring-white/85">
                  {getInitials(user.fullName)}
                </div>
                <div className="min-w-0 flex-1">
                  <p
                    className="line-clamp-2 break-words text-[11.5px] font-medium leading-[1.35] text-[#202f36] [overflow-wrap:anywhere]"
                    title={user.fullName}
                  >
                    {user.fullName}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[#527c8e]">
                    <span className="live-dot h-1.5 w-1.5 rounded-full bg-[#6798aa] text-[#6798aa]" />
                    Webhook activo
                  </p>
                </div>
                <Tooltip content="Cerrar sesión" side="top">
                  <button
                    type="button"
                    onClick={onLogout}
                    aria-label="Cerrar sesión"
                    className="press-sm inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#527c8e] ui-soft hover:bg-white/70 hover:text-[#202f36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85b2c1]/40 active:scale-[0.99] motion-reduce:transform-none"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                  </button>
                </Tooltip>
              </div>
            </div>
          </div>
        </aside>

        {/* Columna 2: workspace central */}
        <main
          className={cn(
            'glass-panel order-1 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-none border-0 shadow-none lg:order-none lg:flex lg:h-full lg:rounded-3xl lg:border lg:shadow-[0_8px_32px_rgba(32,47,54,0.07),inset_0_1px_0_rgba(255,255,255,0.9)]',
            isMobileEvidenceView && 'hidden lg:flex',
          )}
        >
          {!activeOrg ? (
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
              <div className="p-4 sm:p-6">
                <OrganizationsPanel
                  organizations={organizations}
                  activeOrganizationId={activeOrgId}
                  onSelectOrganization={(id) => {
                    handleOrgChange(id);
                    selectTab('inbox');
                  }}
                />
              </div>
            </div>
          ) : (
            <div
              key={`${activeOrgId}:${activeTab}`}
              className="view-enter flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              {activeTab === 'inbox' && (
                <ReportsInboxView
                  organizationId={activeOrg.id}
                  organizationName={activeOrg.name}
                  selectedReport={selectedReport}
                  stats={stats}
                  statsLoading={statsLoading}
                  allReports={analyticsReports}
                  analyticsLoading={analyticsReportsQuery.isLoading}
                  statusFilter={statusFilter}
                  onStatusFilterChange={(value) =>
                    handleDashboardFilterChange(setStatusFilter, value)
                  }
                  riskFilter={riskFilter}
                  onRiskFilterChange={(value) =>
                    handleDashboardFilterChange(setRiskFilter, value)
                  }
                  onSelectReport={handleSelectReport}
                  onClearSelection={() => setSelectedReport(null)}
                  onUpdated={(updated) => setSelectedReport(updated)}
                  onExport={() => setExportOpen(true)}
                />
              )}

              {activeTab === 'workers' && (
                <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                  <div className="p-4 sm:p-6">
                    <WorkersPanel
                      organizationId={activeOrg.id}
                      workers={workers}
                      isLoading={workersQuery.isLoading}
                    />
                  </div>
                </div>
              )}

              {activeTab === 'organizations' && (
                <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                  <div className="p-4 sm:p-6">
                    <OrganizationsPanel
                      organizations={organizations}
                      activeOrganizationId={activeOrg.id}
                      onSelectOrganization={(id) => {
                        handleOrgChange(id);
                        selectTab('inbox');
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </main>

        {/* Columna 3: bandeja derecha */}
        {activeOrg && (
          <aside
            id="inbox-evidence-panel"
            className={cn(
              'glass-panel order-2 min-h-0 w-full shrink-0 flex-1 flex-col overflow-hidden rounded-none border-0 shadow-none lg:order-none lg:flex lg:h-full lg:flex-none lg:w-[340px] lg:rounded-3xl lg:border lg:shadow-[0_8px_32px_rgba(32,47,54,0.07),inset_0_1px_0_rgba(255,255,255,0.9)] xl:w-[370px]',
              isMobileEvidenceView ? 'flex' : 'hidden',
            )}
          >
            <ReportsHistoryPanel
              organizationId={activeOrg.id}
              reports={reports}
              search={search}
              onSearchChange={setSearch}
              statusFilter={statusFilter}
              onStatusFilterChange={setStatusFilter}
              riskFilter={riskFilter}
              onRiskFilterChange={setRiskFilter}
              selectedReportId={selectedReport?.id ?? null}
              onSelectReport={handleSelectReport}
              onSimulate={openSimulate}
              onRefresh={handleManualRefresh}
              isFetching={reportsQuery.isFetching}
              isLoading={reportsQuery.isLoading}
              isError={reportsQuery.isError}
              onRetry={() => reportsQuery.refetch()}
            />
          </aside>
        )}

        {activeOrg && (
          <>
            <SimulateReportModal
              open={simulateOpen}
              organizationId={activeOrg.id}
              workers={workers}
              onClose={() => setSimulateOpen(false)}
              onCreated={() => {
                refreshAllTenantQueries();
                setActiveTab('inbox');
                setMobileInboxView('evidence');
                toast.success('Reporte creado', {
                  description:
                    'La evidencia entró al pipeline de análisis IA.',
                });
              }}
            />

            <AuditExportModal
              open={exportOpen}
              organizationId={activeOrg.id}
              organizationName={activeOrg.name}
              onClose={() => setExportOpen(false)}
            />
          </>
        )}

        <Toaster
          theme="light"
          position="top-right"
          offset={{ top: 20, right: 20 }}
          duration={2800}
          toastOptions={{
            className: 'glass-toast',
            descriptionClassName: 'text-[#527c8e]',
          }}
        />
      </div>
    </MotionConfig>
  );
}
