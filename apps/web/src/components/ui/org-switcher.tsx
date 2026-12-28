'use client';

import { Building2, Check, ChevronDown } from 'lucide-react';
import * as React from 'react';
import { cn } from '@/lib/utils';
import type { Organization } from '@/types/sst';

interface OrgSwitcherProps {
  organizations: Organization[];
  activeOrgId: string;
  onSelect: (orgId: string) => void;
}

const EXIT_MS = 160;

export function OrgSwitcher({
  organizations,
  activeOrgId,
  onSelect,
}: OrgSwitcherProps) {
  const baseId = React.useId();
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const listRef = React.useRef<HTMLDivElement>(null);
  const closeTimerRef = React.useRef<number | null>(null);
  const frameRef = React.useRef<number | null>(null);
  const [mounted, setMounted] = React.useState(false);
  const [visible, setVisible] = React.useState(false);
  const [activeIndex, setActiveIndex] = React.useState(0);

  const activeOrg = organizations.find((org) => org.id === activeOrgId);
  const listboxId = `${baseId}-listbox`;

  const clearTimers = React.useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (frameRef.current !== null) {
      window.cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
  }, []);

  const openList = React.useCallback(() => {
    clearTimers();
    const currentIndex = Math.max(
      0,
      organizations.findIndex((org) => org.id === activeOrgId),
    );
    setActiveIndex(currentIndex);
    setMounted(true);
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = null;
      setVisible(true);
    });
  }, [activeOrgId, clearTimers, organizations]);

  const closeList = React.useCallback(
    (restoreFocus = false) => {
      clearTimers();
      setVisible(false);
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        setMounted(false);
        if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
      }, EXIT_MS);
    },
    [clearTimers],
  );

  const choose = React.useCallback(
    (orgId: string) => {
      if (orgId !== activeOrgId) onSelect(orgId);
      closeList(true);
    },
    [activeOrgId, closeList, onSelect],
  );

  const isOpen = visible;

  React.useEffect(() => {
    if (!mounted) return;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        !triggerRef.current?.contains(target) &&
        !listRef.current?.contains(target)
      ) {
        closeList();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeList(true);
      }
    };

    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mounted, closeList]);

  React.useEffect(() => {
    if (!isOpen) return;
    listRef.current?.focus({ preventScroll: true });
  }, [isOpen]);

  React.useEffect(
    () => () => {
      clearTimers();
    },
    [clearTimers],
  );

  function handleTriggerKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) openList();
    }
  }

  function handleListKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (organizations.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % organizations.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex(
        (index) => (index - 1 + organizations.length) % organizations.length,
      );
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActiveIndex(organizations.length - 1);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const org = organizations[activeIndex];
      if (org) choose(org.id);
    } else if (event.key === 'Tab') {
      closeList();
    }
  }

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => (isOpen ? closeList(true) : openList())}
        onKeyDown={handleTriggerKeyDown}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={mounted ? listboxId : undefined}
        title={activeOrg?.name}
        className="glass-pill press-sm flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-full px-3 py-2 text-left text-[11.5px] font-medium text-[#202f36] outline-none ui-soft hover:border-[#cfe1e8] hover:bg-white/75 focus-visible:ring-2 focus-visible:ring-[#85b2c1]/35 active:scale-[0.99] motion-reduce:transform-none"
      >
        <Building2 className="h-3.5 w-3.5 shrink-0 text-[#527c8e]" />
        <span className="line-clamp-2 min-w-0 flex-1 break-words leading-[1.35] [overflow-wrap:anywhere]">
          {activeOrg?.name ?? 'Seleccionar empresa'}
        </span>
        <ChevronDown
          className={cn(
            'h-3.5 w-3.5 shrink-0 text-[#527c8e] transition-transform duration-150 ease-out-strong motion-reduce:transition-none',
            isOpen && 'rotate-180',
          )}
        />
      </button>

      {mounted && (
        <div
          ref={listRef}
          id={listboxId}
          role="listbox"
          aria-label="Empresas disponibles"
          aria-activedescendant={
            organizations[activeIndex]
              ? `${baseId}-option-${activeIndex}`
              : undefined
          }
          tabIndex={-1}
          data-state={visible ? 'open' : 'closed'}
          onKeyDown={handleListKeyDown}
          className="popover-surface glass-card absolute inset-x-0 top-[calc(100%+6px)] z-50 max-h-64 overflow-y-auto overscroll-contain rounded-2xl p-1 outline-none"
        >
          {organizations.map((org, index) => {
            const isSelected = org.id === activeOrgId;
            const isHighlighted = index === activeIndex;
            return (
              <button
                key={org.id}
                id={`${baseId}-option-${index}`}
                type="button"
                role="option"
                aria-selected={isSelected}
                tabIndex={-1}
                onPointerMove={() => setActiveIndex(index)}
                onClick={() => choose(org.id)}
                className={cn(
                  'flex w-full items-start gap-2 rounded-[6px] px-2.5 py-2 text-left transition-colors duration-150 ease-out-strong',
                  isHighlighted || isSelected ? 'bg-white/75' : 'bg-transparent',
                )}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11.5px] font-medium text-[#202f36]">
                    {org.name}
                  </p>
                  <p className="mt-0.5 truncate font-mono text-[10px] tabular-nums text-[#527c8e]">
                    NIT {org.nit} · Riesgo {org.riskLevel}
                  </p>
                </div>
                {isSelected && (
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#527c8e]" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
