import * as React from 'react';
import { cn } from '@/lib/utils';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      'flex h-9 w-full min-w-0 rounded-[9px] border border-ink-900/15 bg-paper-50 px-3 text-[13px] text-ink-900 caret-moss-700 transition-[border-color,box-shadow,background-color] duration-150 ease-out-strong placeholder:text-ink-400 hover:border-ink-900/25 focus-visible:border-moss-600 focus-visible:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-600/15 disabled:cursor-not-allowed disabled:bg-paper-100 disabled:opacity-60',
      className,
    )}
    {...props}
  />
));
Input.displayName = 'Input';
