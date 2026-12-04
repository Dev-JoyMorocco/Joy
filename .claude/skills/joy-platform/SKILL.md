---
name: joy-platform
description: Architecture and data-model map for the JoyPlatform monorepo (NestJS backend + admin/booking/driver Next.js apps + packages/shared). Load before changing anything that touches orders, Shopify ingestion, or a field shown in more than one app, and before adding an entity, endpoint, or app route.
---

# JoyPlatform architecture

Deployment, ports, Dockerfiles, and Coolify env vars live in `CLAUDE.md` at the repo root. This skill covers the **data model and the flows**, which `CLAUDE.md` does not.

## The one fact that explains the schema

**One `orders` row is one Shopify _line item_, not one Shopify order.** A Shopify order with three tours becomes three rows sharing a `shopifyOrderId` and differing by `lineItemIndex`. The natural key is therefore `(shopifyOrderId, lineItemIndex)`, and almost every ingestion bug traces back to treating `shopifyOrderId` alone as unique.

## Entities (`backend/src/**/entities/*.entity.ts`)

`Order` is the hub. Its relations:

- → `ShopifyStore` (many-to-one, by `storeId` = the store's `internalName`, not a UUID)
- → `TourCodeMapping` (nullable; resolves `tourCode` from `shopifyProductId`)
- → `TransportType` (nullable, `createForeignKeyConstraints: false` — matched by `code` string)
- → `User` (nullable; assignee)
- ← `Supplement[]`, `OrderHistory[]` (both `onDelete: CASCADE`)

Standalone: `Customer` (Shopify customers), `RoomTypeRule` (campType + pax → default room type, applied in `OrdersService.create`), `PushSubscription` (→ `User`), `WebhookLog` (raw webhook payloads as `jsonb` — the audit trail, and the only place the original Shopify payload survives).

Enums in `order.entity.ts`: `OrderStatus`, `TourType` (`Shared`/`Private`), `PaymentStatus`, `FinancialStatus`. Roles in `user.entity.ts`: `Owner`, `Admin`, `Travel Agent`, `Driver`, `Finance`.

## Two write paths into `orders` — keep them in sync

1. **Webhooks** — `webhooks.service.ts`, routes under `@Controller('webhooks/shopify')`. Real-time.
2. **Bulk sync** — `sync.service.ts` → `shopify-parser.service.ts`. Backfill and recovery.

Both end at `OrdersService.create()`. They have drifted before: each once had its own copy of the line-item property parser. Property parsing is now consolidated in `ShopifyParserService.parseLineItemProperties()` — **do not reintroduce a second parser.** If you change ingestion, change it for both paths or in the shared service.

## Shopify booking fields

Arrival date, pickup address, tour type and arrival time come from Shopify **line item properties**, whose `name` is the customer-facing *translated label* (`Fecha`, `Arrival date`). Canonical `_`-prefixed keys (`_arrival_date` in ISO, `_pickup_address`, `_tour_type`, `_arrival_time`) are emitted by each store's **theme**, which is not in this repo. See the `shopify-canonical-property-keys` memory for the theme IDs and the three-layer resolution order.

## Frontend

`packages/shared/` holds `types.ts`, `api-client.ts`, and `hooks.ts`. Each app re-exports them through thin shims — `apps/*/src/lib/hooks.ts` is one line: `export * from '@joy/shared/hooks'`.

**A change in `packages/shared` hits backend-adjacent code and all three apps at once.** `useOrders` alone has six call sites across booking, admin, and driver. Check every caller before changing a shared hook's behavior; prefer fixing at the page level when the change is page-specific (e.g. debouncing a search box belongs in the page, not in `useOrders`).

Route counts: admin 11 pages, booking 7, driver 4. Driver is read-only and scoped server-side by `assignedTransportCode`.

## Hazards

- **`synchronize: true` is on in production** (`backend/src/config/database.config.ts`). Entity edits auto-migrate on boot. Adding a unique constraint **fails** while violating rows exist — clean data first. There is no migrations directory.
- **No unique constraint on `(shopifyOrderId, lineItemIndex)`** — only a plain `@Index`. Duplicate orders are possible and have occurred; `GET /orders/duplicates` and `DELETE /orders/duplicates` exist to clean them (the delete keeps the *oldest* row, which may not be the one staff edited).
- **Webhook handlers do slow Shopify API work before responding**, which can exceed Shopify's 5s timeout and trigger retries.
- **`node_modules` is often absent** in fresh checkouts — `npm ci` in `backend/` before any typecheck or build; don't claim a build passed without running it.
