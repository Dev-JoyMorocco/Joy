/**
 * Re-exported from the shared package.
 *
 * This file used to hold a per-app Tailwind class table, duplicated between
 * Admin and Booking because Tailwind only scans an app's own src/ and would
 * strip a class string written in packages/shared. Badge colours are arbitrary
 * hex codes now and are applied as inline styles, so there is nothing left for
 * Tailwind to miss and nothing left to keep in step by hand.
 */
export {
  STORE_COLOR_PRESETS,
  normalizeStoreColor,
  resolveStoreColor,
  prefersDarkText,
  storeBadgeStyle,
} from '@joy/shared/store-colors';
