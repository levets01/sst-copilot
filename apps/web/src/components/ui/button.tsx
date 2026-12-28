import * as React from 'react';
import { cn } from '@/lib/utils';

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?:
    | 'default'
    | 'accent'
    | 'secondary'
    | 'outline'
    | 'ghost'
    | 'destructive';
  size?: 'default' | 'sm' | 'lg' | 'icon' | 'icon-sm';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'default', size = 'default', ...props }, ref) => {
    const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
      default: 'bg-ink-900 text-paper-50 hover:bg-ink-800 active:bg-ink-900',
      accent:
        'bg-moss-700 text-paper-50 hover:bg-moss-800 active:bg-moss-900',
      secondary:
        'bg-ink-900/[0.06] text-ink-800 hover:bg-ink-900/[0.09] active:bg-ink-900/[0.12]',
      outline:
        'border border-ink-900/15 bg-paper-50 text-ink-700 hover:border-ink-900/25 hover:bg-white hover:text-ink-900 active:bg-paper-100',
      ghost:
        'text-ink-600 hover:bg-ink-900/[0.06] hover:text-ink-900 active:bg-ink-900/[0.09]',
      destructive:
        'bg-danger-600 text-paper-50 hover:bg-danger-700 active:bg-danger-700',
    };

    const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
      default: 'h-9 px-3.5 text-[13px]',
      sm: 'h-8 px-3 text-xs',
      lg: 'h-11 px-5 text-sm',
      icon: 'h-9 w-9',
      'icon-sm': 'h-8 w-8',
    };

    return (
      <button
        ref={ref}
        className={cn(
          'inline-flex shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-[9px] font-medium transition-[background-color,border-color,color,transform,opacity] duration-200 ease-out-strong active:scale-[0.98] active:duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-600/45 focus-visible:ring-offset-2 focus-visible:ring-offset-paper-100 disabled:pointer-events-none disabled:opacity-50 motion-reduce:transform-none motion-reduce:transition-none [&_svg]:shrink-0',
          variants[variant],
          sizes[size],
          className,
        )}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';
