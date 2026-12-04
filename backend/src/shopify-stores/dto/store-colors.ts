/**
 * Store badge colours.
 *
 * Deliberately duplicated from STORE_COLORS in packages/shared/src/types.ts
 * rather than imported: the backend is not part of the npm workspace, and its
 * Docker build context is `backend/` alone, so `@joy/shared` cannot resolve
 * here at compile time or in the image.
 *
 * Keep the two lists identical. The shared copy is what Admin offers and
 * Booking renders; this copy is what the API will accept.
 */
export const STORE_COLORS = [
  'sky',
  'rose',
  'amber',
  'cyan',
  'fuchsia',
  'lime',
  'orange',
  'violet',
  'emerald',
  'slate',
] as const;

export type StoreColor = (typeof STORE_COLORS)[number];
