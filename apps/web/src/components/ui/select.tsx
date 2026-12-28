import { ChevronDown } from 'lucide-react';
import * as React from 'react';
import { cn } from '@/lib/utils';

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => (
  <div className="relative min-w-0">
    <select
      ref={ref}
      className={cn(
        'h-9 w-full min-w-0 cursor-pointer appearance-none truncate rounded-[9px] border border-ink-900/15 bg-paper-50 pl-3 pr-8 text-xs font-medium text-ink-700 transition-[border-color,box-shadow,background-color] duration-150 ease-out-strong hover:border-ink-900/25 focus-visible:border-moss-600 focus-visible:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-600/15 disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    >
      {children}
    </select>
    <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400" />
  </div>
));
Select.displayName = 'Select';
