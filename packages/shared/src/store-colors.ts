/**
 * Store badge colours.
 *
 * A store's colour is stored as a `#rrggbb` hex code, so Admin can pick any
 * colour rather than one of ten. The badge is therefore styled inline — there
 * is no Tailwind class for an arbitrary colour — which is also why this logic
 * can live in the shared package at last: it holds no class strings for
 * Tailwind to miss.
 *
 * The backend keeps its own validation in
 * backend/src/shopify-stores/dto/store-colors.ts, because it sits outside the
 * npm workspace and cannot import this file.
 */

/**
 * The pool a store's colour is drawn from when nobody has picked one.
 *
 * Not offered in the Admin picker: that is the full spectrum now. These are
 * only what resolveStoreColor hashes a store name into, chosen to stay apart
 * from each other so two stores rarely look alike before anyone sets them.
 */
export const AUTO_STORE_COLORS = [
  '#0ea5e9', // sky
  '#06b6d4', // cyan
  '#10b981', // emerald
  '#84cc16', // lime
  '#f59e0b', // amber
  '#f97316', // orange
  '#f43f5e', // rose
  '#d946ef', // fuchsia
  '#8b5cf6', // violet
  '#64748b', // slate
] as const;

/**
 * Colours were named before they were hex codes. Stores set in that era still
 * hold 'amber' or 'emerald', and a name that reached a browser before the
 * database was migrated must still render as the colour someone chose.
 */
const LEGACY_NAMES: Record<string, string> = {
  sky: '#0ea5e9',
  cyan: '#06b6d4',
  emerald: '#10b981',
  lime: '#84cc16',
  amber: '#f59e0b',
  orange: '#f97316',
  rose: '#f43f5e',
  fuchsia: '#d946ef',
  violet: '#8b5cf6',
  slate: '#64748b',
};

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/**
 * Accepts '#abc', 'ABCDEF', '#abcdef' or a legacy colour name and returns a
 * canonical '#rrggbb'. Returns null for anything it does not recognise, so a
 * bad value falls back to the derived colour rather than rendering as nothing.
 */
export function normalizeStoreColor(value?: string | null): string | null {
  if (!value) return null;

  const trimmed = value.trim();
  const legacy = LEGACY_NAMES[trimmed.toLowerCase()];
  if (legacy) return legacy;

  const match = HEX.exec(trimmed);
  if (!match) return null;

  const digits = match[1].toLowerCase();
  const full =
    digits.length === 3
      ? digits
          .split('')
          .map((d) => d + d)
          .join('')
      : digits;

  return `#${full}`;
}

/**
 * The colour to paint a store's badge: the one chosen, or one derived from the
 * store's name so a newly connected store is still distinguishable before
 * anyone picks one.
 */
export function resolveStoreColor(storeId?: string | null, chosen?: string | null): string {
  const explicit = normalizeStoreColor(chosen);
  if (explicit) return explicit;
  if (!storeId) return '#64748b';

  let hash = 0;
  for (let i = 0; i < storeId.length; i++) {
    hash = (hash * 31 + storeId.charCodeAt(i)) | 0;
  }
  return AUTO_STORE_COLORS[Math.abs(hash) % AUTO_STORE_COLORS.length];
}

/**
 * Relative luminance, per WCAG 2.x. Used to decide whether text on this colour
 * should be black or white — a fixed choice would be unreadable on half the
 * spectrum, and the whole point of the change is that any colour is allowed.
 */
function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const channels = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/** True when black text reads better than white on this colour. */
export function prefersDarkText(hex: string): boolean {
  return luminance(hex) > 0.45;
}

/**
 * Inline style for a store badge. Solid fill rather than the pale tint the
 * named palette used: a tint has to be computed per theme, and a solid chip
 * reads the same in light and dark mode whatever colour is chosen.
 */
export function storeBadgeStyle(hex: string): {
  backgroundColor: string;
  color: string;
  borderColor: string;
} {
  return {
    backgroundColor: hex,
    color: prefersDarkText(hex) ? '#111827' : '#ffffff',
    borderColor: hex,
  };
}
