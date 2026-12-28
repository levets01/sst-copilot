import * as React from 'react';
import { cn } from '@/lib/utils';

type BadgeTone =
  | 'slate'
  | 'emerald'
  | 'amber'
  | 'orange'
  | 'red'
  | 'sky'
  | 'violet';

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  dot?: boolean;
}

/* Etiquetas de bajo contraste: fondo tenue, borde 1px, sin colores neón */
const toneStyles: Record<BadgeTone, string> = {
  slate: 'border-[#cfe1e8] bg-[#f4f8fa] text-[#446574]',
  emerald: 'border-[#cfe1e8] bg-[#eef5f8] text-[#446574]',
  amber: 'border-[#bdd6e0] bg-[#eef5f8] text-[#446574]',
  orange: 'border-[#e3c4ba] bg-[#fbf2ef] text-[#8a3b2c]',
  red: 'border-[#dcb1a4] bg-[#f8ece8] text-[#7a2f21]',
  sky: 'border-[#bdd6e0] bg-[#eef5f8] text-[#446574]',
  violet: 'border-[#cfe1e8] bg-[#f4f8fa] text-[#446574]',
};

const dotStyles: Record<BadgeTone, string> = {
  slate: 'bg-[#6798aa]',
  emerald: 'bg-[#6798aa]',
  amber: 'bg-[#85b2c1]',
  orange: 'bg-[#8a3b2c]',
  red: 'bg-[#7a2f21]',
  sky: 'bg-[#85b2c1]',
  violet: 'bg-[#6798aa]',
};

export function Badge({
  className,
  tone = 'slate',
  dot = false,
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-[5px] border px-1.5 py-0.5 text-[10.5px] font-medium leading-4 tracking-[0.005em]',
        toneStyles[tone],
        className,
      )}
      {...props}
    >
      {dot && <span className={cn('h-1.5 w-1.5 rounded-full', dotStyles[tone])} />}
      {children}
    </span>
  );
}
