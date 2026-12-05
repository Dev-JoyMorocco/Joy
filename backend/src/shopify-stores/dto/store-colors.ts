/**
 * Store badge colour validation.
 *
 * A colour is a '#rrggbb' hex code: Admin offers a full picker, not a fixed
 * palette. Deliberately duplicated from packages/shared/src/store-colors.ts
 * rather than imported — the backend is not part of the npm workspace, and its
 * Docker build context is backend/ alone, so @joy/shared cannot resolve here.
 */

/** Canonical stored form. Six digits, lower case, leading '#'. */
export const STORE_COLOR_PATTERN = /^#[0-9a-f]{6}$/;

/**
 * What the API accepts: three or six digits, either case, '#' optional.
 * Normalised to the canonical form before it is stored.
 */
export const STORE_COLOR_INPUT_PATTERN = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/**
 * Colours were named before they were hex codes. Stores configured in that era
 * still hold 'amber' or 'emerald' until the migration rewrites them, and a
 * client may still send one.
 */
export const LEGACY_STORE_COLOR_NAMES: Record<string, string> = {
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

/**
 * Returns the canonical '#rrggbb' form, or null for a value that is not a
 * colour. Null input means "derive it from the store name" and is preserved.
 */
export function normalizeStoreColor(value?: string | null): string | null {
  if (value === null || value === undefined) return null;

  const trimmed = String(value).trim();
  if (!trimmed) return null;

  const legacy = LEGACY_STORE_COLOR_NAMES[trimmed.toLowerCase()];
  if (legacy) return legacy;

  const match = STORE_COLOR_INPUT_PATTERN.exec(trimmed);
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
 * True for anything normalizeStoreColor can make sense of, and for the three
 * ways a client says "no colour": null, undefined and an empty field. Those
 * normalise to null, so rejecting them here would refuse a value this module
 * accepts everywhere else — clearing the colour would fail validation.
 */
export function isStoreColor(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value !== 'string') return false;
  if (!value.trim()) return true;
  return normalizeStoreColor(value) !== null;
}
