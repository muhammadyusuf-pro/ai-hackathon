import React from 'react';
import {
  Milk,
  Croissant,
  Hexagon,
  Beef,
  Egg,
  Droplets,
  Wheat,
  Sprout,
  Package,
} from 'lucide-react';

const ICON_MAP = {
  milk: { Icon: Milk, bg: 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300' },
  bread: { Icon: Croissant, bg: 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300' },
  sugar: { Icon: Hexagon, bg: 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300' },
  beef: { Icon: Beef, bg: 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300' },
  eggs: { Icon: Egg, bg: 'bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300' },
  oil: { Icon: Droplets, bg: 'bg-yellow-50 dark:bg-yellow-950/50 text-yellow-700 dark:text-yellow-300' },
  flour: { Icon: Wheat, bg: 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300' },
  rice: { Icon: Sprout, bg: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300' },
};

export default function ProductIcon({ code, size = 'md' }) {
  const entry = ICON_MAP[code] || { Icon: Package, bg: 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600' };
  const { Icon, bg } = entry;
  const dims = size === 'sm' ? 'w-6 h-6 rounded-md' : 'w-8 h-8 rounded-lg';
  const iconDims = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';

  return (
    <span className={`inline-flex items-center justify-center shrink-0 ${dims} ${bg}`}>
      <Icon className={iconDims} />
    </span>
  );
}
