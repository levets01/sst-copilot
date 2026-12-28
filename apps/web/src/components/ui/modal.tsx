'use client';

import { X } from 'lucide-react';
import * as React from 'react';
import { cn } from '@/lib/utils';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  bodyClassName?: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-2xl',
  bodyClassName,
  headerRight,
  children,
}: ModalProps) {
  const titleId = React.useId();
  const panelRef = React.useRef<HTMLDivElement>(null);
  const onCloseRef = React.useRef(onClose);
  const [mounted, setMounted] = React.useState(open);
  const [visible, setVisible] = React.useState(false);

  React.useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Mantiene el modal montado durante la salida (180ms) para que el cierre
  // sea una transición y no un corte. Entrada 220ms / salida más rápida.
  React.useEffect(() => {
    if (open) {
      setMounted(true);
      const frame = window.requestAnimationFrame(() => setVisible(true));
      return () => window.cancelAnimationFrame(frame);
    }

    setVisible(false);
    const timeout = window.setTimeout(() => setMounted(false), 180);
    return () => window.clearTimeout(timeout);
  }, [open]);

  React.useEffect(() => {
    if (!open) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    // scrollbar-gutter: stable en <html> evita el salto de layout al bloquear.
    document.body.style.overflow = 'hidden';
    panelRef.current?.focus({ preventScroll: true });

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, [open]);

  if (!mounted) return null;

  return (
    <div
      className={cn(
        'modal-overlay fixed inset-0 z-50 flex items-center justify-center bg-ink-900/35 p-3 backdrop-blur-[2px] sm:p-5',
        !visible && 'pointer-events-none',
      )}
      data-state={visible ? 'open' : 'closed'}
      onClick={() => onCloseRef.current()}
      role="presentation"
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-state={visible ? 'open' : 'closed'}
        onClick={(event) => event.stopPropagation()}
        className={cn(
          'modal-panel flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-2xl border border-ink-900/10 bg-paper-50 text-ink-900 shadow-[0_24px_64px_-32px_rgba(27,36,31,0.45)] focus:outline-none',
          maxWidthClass,
        )}
        style={{ touchAction: 'pan-y' }}
      >
        <div className="flex items-center justify-between gap-4 border-b border-ink-900/[0.08] bg-paper-50 px-5 py-4">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="truncate text-sm font-semibold tracking-[-0.01em] text-ink-900"
              title={title}
            >
              {title}
            </h2>
            {subtitle && (
              <p className="mt-1 line-clamp-2 break-words text-xs leading-relaxed text-ink-500">
                {subtitle}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {headerRight}
            <button
              type="button"
              onClick={() => onCloseRef.current()}
              className="press inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-400 transition-colors duration-150 ease-out-strong hover:bg-ink-900/[0.06] hover:text-ink-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-600/40"
              aria-label="Cerrar"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div
          className={cn(
            'overflow-y-auto overscroll-contain p-5',
            bodyClassName,
          )}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
