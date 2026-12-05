import type { StoreColor } from '@/lib/types';

/**
 * Tailwind classes for each store badge colour.
 *
 * These live inside the app's own src/ because Tailwind only scans that folder
 * (see the content globs in tailwind.config.ts). A class string written in
 * packages/shared would be stripped from the build and the badge would render
 * unstyled — silently, since a missing class is not an error.
 *
 * The colour NAMES are shared (STORE_COLORS in @joy/shared/types) so Admin and
 * Booking cannot drift apart; only the styling is per-app.
 */
export const STORE_COLOR_CLASSES: Record<StoreColor, string> = {
  sky: 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-900/50 dark:text-sky-300 dark:border-sky-800/50',
  rose: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-900/50 dark:text-rose-300 dark:border-rose-800/50',
  amber: 'bg-amber-100 text-amber-900 border-amber-200 dark:bg-amber-900/50 dark:text-amber-300 dark:border-amber-800/50',
  cyan: 'bg-cyan-100 text-cyan-800 border-cyan-200 dark:bg-cyan-900/50 dark:text-cyan-300 dark:border-cyan-800/50',
  fuchsia: 'bg-fuchsia-100 text-fuchsia-800 border-fuchsia-200 dark:bg-fuchsia-900/50 dark:text-fuchsia-300 dark:border-fuchsia-800/50',
  lime: 'bg-lime-100 text-lime-900 border-lime-200 dark:bg-lime-900/50 dark:text-lime-300 dark:border-lime-800/50',
  orange: 'bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-900/50 dark:text-orange-300 dark:border-orange-800/50',
  violet: 'bg-violet-100 text-violet-800 border-violet-200 dark:bg-violet-900/50 dark:text-violet-300 dark:border-violet-800/50',
  emerald: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-900/50 dark:text-emerald-300 dark:border-emerald-800/50',
  slate: 'bg-slate-200 text-slate-800 border-slate-300 dark:bg-slate-700/60 dark:text-slate-200 dark:border-slate-600',
};

/**
 * Falls back to a colour derived from the store name when none has been chosen,
 * so a newly connected store is still distinguishable before anyone sets one.
 */
export function resolveStoreColor(
  storeId?: string | null,
  chosen?: StoreColor | null,
): string {
  if (chosen && STORE_COLOR_CLASSES[chosen]) return STORE_COLOR_CLASSES[chosen];
  if (!storeId) return 'bg-muted text-muted-foreground border-border';

  const names = Object.keys(STORE_COLOR_CLASSES) as StoreColor[];
  let hash = 0;
  for (let i = 0; i < storeId.length; i++) {
    hash = (hash * 31 + storeId.charCodeAt(i)) | 0;
  }
  return STORE_COLOR_CLASSES[names[Math.abs(hash) % names.length]];
}
