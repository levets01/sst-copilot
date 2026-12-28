'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';

type TooltipSide = 'top' | 'bottom' | 'left' | 'right';

interface TooltipProps {
  content: React.ReactNode;
  side?: TooltipSide;
  className?: string;
  children: React.ReactElement;
}

const FIRST_DELAY_MS = 500;
const WARM_WINDOW_MS = 400;
const EXIT_MS = 125;
const VIEWPORT_MARGIN = 8;
const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? React.useLayoutEffect : React.useEffect;

// Al cerrar un tooltip el grupo queda "caliente": los vecinos abren al instante.
let lastTooltipClosedAt = 0;
let lastTooltipOpenedAt = 0;

export function Tooltip({
  content,
  side = 'top',
  className,
  children,
}: TooltipProps) {
  const triggerRef = React.useRef<HTMLSpanElement>(null);
  const tooltipRef = React.useRef<HTMLSpanElement>(null);
  const openTimerRef = React.useRef<number | null>(null);
  const exitTimerRef = React.useRef<number | null>(null);
  const frameRef = React.useRef<number | null>(null);
  const tooltipId = React.useId();
  const [mounted, setMounted] = React.useState(false);
  const [visible, setVisible] = React.useState(false);
  const [instant, setInstant] = React.useState(false);
  const [position, setPosition] = React.useState({ top: 0, left: 0 });

  const clearOpenTimer = React.useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
  }, []);

  const updatePosition = React.useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const gap = 8;
    const width = tooltipRef.current?.offsetWidth ?? 0;
    const height = tooltipRef.current?.offsetHeight ?? 0;

    let top = rect.top - gap - height;
    let left = centerX - width / 2;
    if (side === 'bottom') {
      top = rect.bottom + gap;
    } else if (side === 'left') {
      top = centerY - height / 2;
      left = rect.left - gap - width;
    } else if (side === 'right') {
      top = centerY - height / 2;
      left = rect.right + gap;
    }

    const maxLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - width - VIEWPORT_MARGIN);
    const maxTop = Math.max(VIEWPORT_MARGIN, window.innerHeight - height - VIEWPORT_MARGIN);
    left = Math.min(Math.max(left, VIEWPORT_MARGIN), maxLeft);
    top = Math.min(Math.max(top, VIEWPORT_MARGIN), maxTop);

    setPosition({ top, left });
  }, [side]);

  const show = React.useCallback(
    (nextInstant: boolean) => {
      lastTooltipOpenedAt = Date.now();
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      updatePosition();
      setInstant(nextInstant);
      setMounted(true);
      if (frameRef.current !== null) {
        window.cancelAnimationFrame(frameRef.current);
      }
      frameRef.current = window.requestAnimationFrame(() => {
        frameRef.current = null;
        setVisible(true);
      });
    },
    [updatePosition],
  );

  const scheduleOpen = React.useCallback(() => {
    if (typeof window === 'undefined') return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      return;
    }
    clearOpenTimer();
    const lastActivity = Math.max(lastTooltipClosedAt, lastTooltipOpenedAt);
    const isWarm = Date.now() - lastActivity < WARM_WINDOW_MS;
    if (isWarm) {
      show(true);
      return;
    }
    openTimerRef.current = window.setTimeout(() => show(false), FIRST_DELAY_MS);
  }, [clearOpenTimer, show]);

  const hide = React.useCallback(() => {
    clearOpenTimer();
    if (frameRef.current !== null) {
      window.cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    if (mounted) {
      lastTooltipClosedAt = Date.now();
    }
    setVisible(false);
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
    }
    exitTimerRef.current = window.setTimeout(() => {
      exitTimerRef.current = null;
      setMounted(false);
    }, EXIT_MS);
  }, [clearOpenTimer, mounted]);

  useIsomorphicLayoutEffect(() => {
    if (!mounted) return;
    updatePosition();
  }, [mounted, side, updatePosition]);

  React.useEffect(() => {
    if (!mounted) return;
    const close = () => hide();
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [mounted, hide]);

  React.useEffect(
    () => () => {
      clearOpenTimer();
      if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current);
      if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
    },
    [clearOpenTimer],
  );

  const originBySide: Record<TooltipSide, string> = {
    top: 'bottom center',
    bottom: 'top center',
    left: 'center right',
    right: 'center left',
  };

  const child = React.isValidElement<{ 'aria-describedby'?: string }>(children)
    ? React.cloneElement(children, {
        'aria-describedby': mounted ? tooltipId : undefined,
      })
    : children;

  return (
    <>
      <span
        ref={triggerRef}
        className="inline-flex"
        onPointerEnter={scheduleOpen}
        onPointerLeave={hide}
        onPointerDown={hide}
        onFocus={(event) => {
          if (
            event.target instanceof HTMLElement &&
            event.target.matches(':focus-visible')
          ) {
            clearOpenTimer();
            show(false);
          }
        }}
        onBlur={hide}
      >
        {child}
      </span>
      {mounted && typeof document !== 'undefined'
        ? createPortal(
            <div
              className={cn('pointer-events-none fixed z-[70]', className)}
              style={{ top: position.top, left: position.left }}
              aria-hidden="true"
            >
              <span
                ref={tooltipRef}
                id={tooltipId}
                role="tooltip"
                data-state={visible ? 'open' : 'closed'}
                data-instant={instant ? '' : undefined}
                style={
                  {
                    '--tooltip-origin': originBySide[side],
                  } as React.CSSProperties
                }
                className="tooltip-surface inline-flex max-w-[240px] items-center rounded-md bg-ink-900 px-2 py-1 text-[11px] font-medium leading-4 text-paper-50 shadow-[0_4px_16px_-6px_rgba(27,36,31,0.4)]"
              >
                {content}
              </span>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
