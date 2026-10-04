import { Injectable } from '@nestjs/common';
import { TourType } from '../orders/entities/order.entity';
import { parsePhoneNumber, isValidPhoneNumber, CountryCode } from 'libphonenumber-js';

interface ParsedLineItem {
  shopifyLineItemId: string;
  lineItemIndex: number;
  productId?: string;
  tourTitle: string;
  variantTitle: string;
  lineItemPrice: number;
  lineItemDiscount: number;
  quantity: number;
  properties: string;
  productType: string;
  
  // Parsed fields
  tourDate?: Date;
  tourHour?: string;
  tourType?: TourType;
  campType?: string;
  pickupLocation?: string;
  pax?: number;
}

interface ParsedOrder {
  shopifyOrderId: string;
  shopifyOrderNumber: string;
  storeId: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  billingPhone?: string;
  tags: string[];
  note?: string;
  
  // Payment info (shared across all line items)
  shopifyTotalAmount: number;
  originalTotalAmount: number;
  depositAmount: number;
  balanceAmount: number;
  currency: string;
  
  // Shopify statuses
  financialStatus: string;
  fulfillmentStatus?: string;
  
  // Line items (each becomes a separate Order)
  lineItems: ParsedLineItem[];
}

@Injectable()
export class ShopifyParserService {
  /**
   * Parse Shopify JSON order (from API) to structured order data
   */
  parseShopifyOrderJSON(shopifyOrder: any, storeId: string): ParsedOrder {
    // Extract customer info
    const billing = shopifyOrder.billing_address || {};
    const shipping = shopifyOrder.shipping_address || {};
    const customer = shopifyOrder.customer || {};

    const countryCode = billing.country_code || shipping.country_code;
    const customerName = billing.name || shipping.name || `${customer.first_name || ''} ${customer.last_name || ''}`.trim() || 'Unknown';
    const customerEmail = shopifyOrder.email || customer.email || shopifyOrder.contact_email;
    // customer.phone is E.164 from Shopify — prefer it; fall back to address phone + normalize
    const customerPhone = (this.normalizePhone(customer.phone, countryCode))
      ?? (this.normalizePhone(billing.phone || shipping.phone || null, countryCode))
      ?? undefined;
    const billingPhone = (this.normalizePhone(billing.phone || shipping.phone || null, countryCode)) ?? undefined;

    // Extract payment info
    const subtotal = parseFloat(shopifyOrder.subtotal_price || '0');
    const totalDiscount = parseFloat(shopifyOrder.total_discounts || '0');
    const shopifyTotal = parseFloat(shopifyOrder.total_price || '0');
    const originalTotal = subtotal;
    const deposit = shopifyTotal;
    const balance = originalTotal - deposit;

    // Extract tags
    const tags = shopifyOrder.tags ? shopifyOrder.tags.split(',').map((t: string) => t.trim()) : [];

    // Parse line items
    const lineItems = shopifyOrder.line_items.map((item: any, index: number) => {
      const properties = item.properties || [];
      const propertiesText = properties.map((p: any) => `${p.name}: ${p.value}`).join('\n');
      // Parse from the raw array, not the joined text — values contain colons
      const parsedProperties = this.parseLineItemProperties(properties);

      // Parse variant title for PAX and camp type
      const variantData = this.parseVariantTitle(item.variant_title || '');

      return {
        shopifyLineItemId: item.id?.toString() || `${shopifyOrder.id}-${index}`,
        lineItemIndex: index,
        productId: item.product_id?.toString(),
        tourTitle: item.title || item.name,
        variantTitle: item.variant_title || '',
        lineItemPrice: parseFloat(item.price || '0'),
        lineItemDiscount: parseFloat(item.total_discount || '0'),
        quantity: item.quantity || 1,
        properties: propertiesText,
        productType: item.product_type || '',
        tourDate: parsedProperties.tourDate,
        tourHour: parsedProperties.tourHour,
        tourType: this.mapTourType(parsedProperties.tourType || item.product_type),
        campType: variantData.campType,
        pickupLocation: parsedProperties.pickupLocation,
        pax: variantData.pax || item.quantity || 1,
      };
    });

    return {
      shopifyOrderId: shopifyOrder.id?.toString(),
      shopifyOrderNumber: shopifyOrder.name?.toString() || shopifyOrder.name,
      storeId,
      customerName,
      customerEmail,
      customerPhone,
      billingPhone,
      tags,
      note: shopifyOrder.note,
      shopifyTotalAmount: deposit,
      originalTotalAmount: originalTotal,
      depositAmount: deposit,
      balanceAmount: balance,
      currency: shopifyOrder.currency || 'EUR',
      financialStatus: shopifyOrder.financial_status,
      fulfillmentStatus: shopifyOrder.fulfillment_status,
      lineItems,
    };
  }

  /**
   * Parse variant title to extract PAX and camp type
   * Examples:
   * "2 / Campamento Superior (+55€)" → pax: 2, campType: "Campamento Superior (+55€)"
   * "1" → pax: 1, campType: null
   * "Hasta 4 personas / Medio día con Guía" → pax: null, campType: "Hasta 4 personas / Medio día con Guía"
   */
  private parseVariantTitle(variantTitle: string): { pax?: number; campType?: string } {
    if (!variantTitle || variantTitle.trim() === '') {
      return {};
    }

    const trimmed = variantTitle.trim();

    // Check if it contains "/" separator
    if (trimmed.includes('/')) {
      const parts = trimmed.split('/').map(p => p.trim());
      
      // First part - check if it's a number (PAX)
      const firstPart = parts[0];
      const paxMatch = firstPart.match(/^\d+$/);
      
      if (paxMatch) {
        // First part is a pure number → PAX
        // Second part is camp type
        return {
          pax: parseInt(firstPart),
          campType: parts.slice(1).join(' / ').trim() || undefined,
        };
      } else {
        // First part is not a pure number → entire variant is camp type
        return {
          campType: trimmed,
        };
      }
    } else {
      // No "/" separator - check if it's a pure number
      const paxMatch = trimmed.match(/^\d+$/);
      
      if (paxMatch) {
        // It's a pure number → PAX only
        return {
          pax: parseInt(trimmed),
        };
      } else {
        // It's text → camp type only
        return {
          campType: trimmed,
        };
      }
    }
  }

  /**
   * Canonical, language-independent property keys emitted by the theme
   * (snippets/arrival-info.liquid). The leading underscore hides them from the
   * customer's cart, checkout and confirmation email while keeping them in the API.
   */
  private static readonly CANONICAL_KEYS: Record<string, string> = {
    _arrival_date: 'tourDate',
    _arrival_time: 'tourHour',
    _tour_type: 'tourType',
    _pickup_address: 'pickupLocation',
  };

  /**
   * Localized labels, used only for orders placed before a store's theme shipped
   * the canonical keys. Adding a language here is a stop-gap, not the fix — the
   * fix is the `_`-prefixed input in that store's theme.
   */
  private static readonly LEGACY_LABELS: Record<string, string[]> = {
    // "tour date" is the live EN label as of Oct 2026; "arrival date" is the older
    // one still present on historical orders. Both must resolve.
    tourDate: ['arrival date', 'tour date', 'fecha', 'date d arrivee', 'anreisedatum'],
    tourHour: ['time', 'hour', 'hora', 'heure', 'uhrzeit'],
    tourType: ['tour type', 'tipo del tour', 'tipo de tour', 'type de tour'],
    pickupLocation: [
      'pickup address', 'recogida', 'direccion de recogida',
      'adresse de prise en charge', 'abholadresse',
    ],
  };

  /**
   * Resolves a line item's properties into structured booking fields.
   *
   * Three layers, in priority order:
   *   1. canonical `_` keys        — identical in every store, any language
   *   2. value shape               — a value that parses as a date IS the date,
   *                                  whatever the label says (covers stores whose
   *                                  theme hasn't shipped the keys yet)
   *   3. localized labels          — kept so historical orders still parse
   *
   * Pass the raw Shopify array (`item.properties`), not the joined text: values
   * legitimately contain colons and the text form loses them.
   */
  parseLineItemProperties(rawProperties: any[]): any {
    const result: any = {};
    const pairs = (rawProperties || [])
      .filter((p) => p && p.name != null && p.value != null)
      .map((p) => ({ name: String(p.name), value: String(p.value).trim() }))
      .filter((p) => p.value !== '');

    // Layer 1 — canonical keys
    for (const { name, value } of pairs) {
      const field = ShopifyParserService.CANONICAL_KEYS[name.trim().toLowerCase()];
      if (field) this.assignProperty(result, field, value);
    }

    // Layer 3 — localized labels (run before inference: an explicit label beats a guess)
    const unmatched: { name: string; value: string }[] = [];
    for (const { name, value } of pairs) {
      if (ShopifyParserService.CANONICAL_KEYS[name.trim().toLowerCase()]) continue;

      const norm = ` ${this.normalizeLabel(name)} `;
      const field = Object.keys(ShopifyParserService.LEGACY_LABELS).find((f) =>
        ShopifyParserService.LEGACY_LABELS[f].some((a) => norm.includes(` ${a} `)),
      );

      if (field) this.assignProperty(result, field, value);
      else unmatched.push({ name, value });
    }

    // Layer 2 — infer from the value for anything still unresolved. Deliberately
    // limited to date / time / tour type: those have recognizable shapes. Pickup
    // is free text, so guessing it would misfile unrelated properties.
    for (const { value } of unmatched) {
      const asDate = !result.tourDate ? this.parseDate(value) : undefined;
      if (asDate) {
        result.tourDate = asDate;
        continue;
      }

      const asHour = !result.tourHour ? this.parseHour(value) : undefined;
      if (asHour) {
        result.tourHour = asHour;
        continue;
      }

      if (!result.tourType && this.mapTourType(value)) {
        result.tourType = value;
      }
    }

    return result;
  }

  /** First non-empty value wins, so a canonical key is never overwritten by a label. */
  private assignProperty(result: any, field: string, value: string): void {
    if (field === 'tourDate') {
      if (!result.tourDate) result.tourDate = this.parseDate(value);
    } else if (field === 'tourHour') {
      if (!result.tourHour) result.tourHour = this.parseHour(value);
    } else if (!result[field]) {
      result[field] = value;
    }
  }

  /**
   * "Arrival date(*)", "Fecha :" and "Dirección de recogida" all normalize to a
   * comparable, accent-free label — so LEGACY_LABELS can be written unaccented.
   */
  private normalizeLabel(name: string): string {
    return name
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Parse the joined "name: value" text form — for callers that only have
   * `order.lineItemProperties.raw` (e.g. a backfill over historical orders).
   * Splits on the FIRST colon so values keep theirs.
   */
  parsePropertiesText(properties: string): any {
    const pairs = properties
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const i = line.indexOf(':');
        return i === -1
          ? { name: line, value: '' }
          : { name: line.slice(0, i), value: line.slice(i + 1).trim() };
      });

    return this.parseLineItemProperties(pairs);
  }

  /**
   * Parse date in multiple formats. ISO first — that's what the theme's
   * `_arrival_date` sends, and it's unambiguous.
   */
  parseDate(dateStr: string): Date | undefined {
    if (!dateStr) return undefined;
    const cleaned = dateStr.trim();

    // ISO: "2026-10-06" (canonical `_arrival_date`)
    const iso = cleaned.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (iso) {
      const year = parseInt(iso[1]);
      const month = parseInt(iso[2]) - 1;
      const day = parseInt(iso[3]);
      const date = new Date(Date.UTC(year, month, day));
      if (date.getUTCMonth() === month && date.getUTCDate() === day) return date;
      return undefined;
    }

    // Text month: "12 Feb, 2026" / "23 abr, 2026"
    const format1 = cleaned.match(/^(\d{1,2})\s+(\p{L}+),?\s+(\d{4})$/u);
    if (format1) {
      const day = parseInt(format1[1]);
      const month = this.monthToNumber(format1[2]);
      const year = parseInt(format1[3]);
      if (month !== -1) {
        return new Date(Date.UTC(year, month, day));
      }
    }

    // Slash: "23/06/2025" (DD/MM/YYYY)
    const format2 = cleaned.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (format2) {
      const day = parseInt(format2[1]);
      const month = parseInt(format2[2]) - 1; // Month is 0-indexed
      const year = parseInt(format2[3]);
      const date = new Date(Date.UTC(year, month, day));
      if (date.getUTCMonth() === month && date.getUTCDate() === day) return date;
    }

    return undefined;
  }

  /** "16h" → "16:00", "16h30" → "16:30", "16:30" → "16:30" */
  parseHour(hourStr: string | undefined): string | undefined {
    if (!hourStr) return undefined;
    const cleaned = hourStr.trim();

    const hMatch = cleaned.match(/^(\d{1,2})\s*h\s*(\d{2})?$/i);
    if (hMatch) {
      const hour = parseInt(hMatch[1]);
      if (hour > 23) return undefined;
      return `${String(hour).padStart(2, '0')}:${hMatch[2] || '00'}`;
    }

    const colonMatch = cleaned.match(/^(\d{1,2}):(\d{2})$/);
    if (colonMatch) {
      const hour = parseInt(colonMatch[1]);
      if (hour > 23 || parseInt(colonMatch[2]) > 59) return undefined;
      return `${String(hour).padStart(2, '0')}:${colonMatch[2]}`;
    }

    return undefined;
  }

  private monthToNumber(monthStr: string): number {
    const months: Record<string, number> = {
      'jan': 0, 'ene': 0, 'january': 0, 'enero': 0,
      'feb': 1, 'february': 1, 'febrero': 1,
      'mar': 2, 'march': 2, 'marzo': 2,
      'apr': 3, 'abr': 3, 'april': 3, 'abril': 3,
      'may': 4, 'mayo': 4,
      'jun': 5, 'june': 5, 'junio': 5,
      'jul': 6, 'july': 6, 'julio': 6,
      'aug': 7, 'ago': 7, 'august': 7, 'agosto': 7,
      'sep': 8, 'september': 8, 'septiembre': 8,
      'oct': 9, 'october': 9, 'octubre': 9,
      'nov': 10, 'november': 10, 'noviembre': 10,
      'dec': 11, 'dic': 11, 'december': 11, 'diciembre': 11,
    };

    return months[monthStr.toLowerCase()] ?? -1;
  }

  mapTourType(typeStr: string | undefined): TourType | undefined {
    if (!typeStr) return undefined;
    const lower = typeStr.toLowerCase();
    if (lower.includes('private') || lower.includes('privado') || lower.includes('privé') || lower.includes('privato')) {
      return TourType.PRIVATE;
    }
    if (
      lower.includes('shared') || lower.includes('compartido') ||
      lower.includes('grupo') || lower.includes('partagé') || lower.includes('condiviso')
    ) {
      return TourType.SHARED;
    }
    return undefined;
  }

  // Keep existing CSV methods for backward compatibility
  parseShopifyOrder(csvRow: any): ParsedOrder {
    return {} as ParsedOrder;
  }

  /**
   * Normalize a phone number to E.164 format (+XXXXXXXXXXX).
   * Uses libphonenumber-js with the ISO 3166-1 alpha-2 countryCode hint
   * to resolve numbers that lack an international prefix.
   */
  normalizePhone(phone: string | null | undefined, countryCode?: string): string | null {
    if (!phone) return null;

    const raw = phone.trim();

    try {
      const country = countryCode?.toUpperCase() as CountryCode | undefined;
      const parsed = parsePhoneNumber(raw, country);
      if (parsed && isValidPhoneNumber(raw, country)) {
        return parsed.format('E.164');
      }
    } catch {
      // fall through
    }

    // Already looks like E.164 — return as-is
    if (/^\+\d{7,15}$/.test(raw.replace(/[\s\-().]/g, ''))) {
      return raw.replace(/[\s\-().]/g, '');
    }

    return raw; // can't normalize — store as-is
  }
}
