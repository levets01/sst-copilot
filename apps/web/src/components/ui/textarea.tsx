import * as React from 'react';
import { cn } from '@/lib/utils';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'flex min-h-[92px] w-full min-w-0 resize-y rounded-[9px] border border-ink-900/15 bg-paper-50 px-3.5 py-2.5 text-[13px] text-ink-900 caret-moss-700 transition-[border-color,box-shadow,background-color] duration-150 ease-out-strong placeholder:text-ink-400 hover:border-ink-900/25 focus-visible:border-moss-600 focus-visible:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-600/15 disabled:cursor-not-allowed disabled:opacity-50',
      className,
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';
