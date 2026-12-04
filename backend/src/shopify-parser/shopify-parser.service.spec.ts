import { ShopifyParserService } from './shopify-parser.service';
import { TourType } from '../orders/entities/order.entity';

/**
 * Covers the three layers of property resolution:
 *   1. canonical `_` keys emitted by the themes (language-independent)
 *   2. value-shape inference (a value that parses as a date IS the date)
 *   3. legacy localized labels, kept so historical orders still parse
 *
 * The fixtures are real shapes taken from the EN and ES stores.
 */
describe('ShopifyParserService — line item properties', () => {
  let parser: ShopifyParserService;

  beforeEach(() => {
    parser = new ShopifyParserService();
  });

  const iso = (d?: Date) => (d ? d.toISOString().slice(0, 10) : undefined);

  describe('layer 1 — canonical keys', () => {
    it('reads the canonical keys regardless of the storefront language', () => {
      const r = parser.parseLineItemProperties([
        { name: 'Tipo del tour', value: 'Compartido' },
        { name: 'Fecha', value: '6 oct, 2026' },
        { name: 'Recogida', value: 'Riad 16 Art' },
        { name: '_tour_type', value: 'Compartido' },
        { name: '_arrival_date', value: '2026-10-06' },
        { name: '_pickup_address', value: 'Riad 16 Art' },
        { name: '_arrival_time', value: '16h' },
      ]);

      expect(iso(r.tourDate)).toBe('2026-10-06');
      expect(r.tourHour).toBe('16:00');
      expect(r.pickupLocation).toBe('Riad 16 Art');
      expect(parser.mapTourType(r.tourType)).toBe(TourType.SHARED);
    });

    it('prefers the canonical key over a conflicting localized label', () => {
      const r = parser.parseLineItemProperties([
        { name: '_arrival_date', value: '2026-10-06' },
        { name: 'Fecha', value: '01/01/1999' },
      ]);
      expect(iso(r.tourDate)).toBe('2026-10-06');
    });
  });

  describe('layer 3 — legacy localized labels', () => {
    it('parses a Spanish order placed before the theme update', () => {
      const r = parser.parseLineItemProperties([
        { name: 'Tipo del tour', value: 'Compartido' },
        { name: 'Fecha', value: '6 oct, 2026' },
        { name: 'Recogida', value: 'Riad 16 Art' },
        { name: 'Hora', value: '16h' },
      ]);

      expect(iso(r.tourDate)).toBe('2026-10-06');
      expect(r.tourHour).toBe('16:00');
      expect(r.pickupLocation).toBe('Riad 16 Art');
      expect(parser.mapTourType(r.tourType)).toBe(TourType.SHARED);
    });

    it('parses an English order placed before the theme update', () => {
      const r = parser.parseLineItemProperties([
        { name: 'Tour type', value: 'Shared' },
        { name: 'Arrival date', value: '12 Feb, 2026' },
        { name: 'Pickup address', value: 'Riad Golden Palm, Al Qarya, 40000' },
      ]);

      expect(iso(r.tourDate)).toBe('2026-02-12');
      expect(r.pickupLocation).toBe('Riad Golden Palm, Al Qarya, 40000');
    });

    it('recovers dates from the malformed "Arrival date(*)" label', () => {
      // Three real orders carried this label and silently lost their tour date.
      expect(
        iso(parser.parseLineItemProperties([
          { name: 'Arrival date(*)', value: '29 ene, 2024' },
        ]).tourDate),
      ).toBe('2024-01-29');

      expect(
        iso(parser.parseLineItemProperties([
          { name: 'Arrival date(*)', value: '27/01/2024' },
        ]).tourDate),
      ).toBe('2024-01-27');
    });

    it('matches accented labels written without accents in the alias list', () => {
      const r = parser.parseLineItemProperties([
        { name: 'Dirección de recogida', value: 'Riad Tifawin' },
      ]);
      expect(r.pickupLocation).toBe('Riad Tifawin');
    });
  });

  describe('layer 2 — value-shape inference', () => {
    it('finds a date and time in a language nobody configured', () => {
      const r = parser.parseLineItemProperties([
        { name: 'Saapumispaiva', value: '15/03/2027' },
        { name: 'Kellonaika', value: '9h30' },
      ]);

      expect(iso(r.tourDate)).toBe('2027-03-15');
      expect(r.tourHour).toBe('09:30');
    });

    it('does not misfile an unrelated property as the pickup address', () => {
      const r = parser.parseLineItemProperties([
        { name: 'Gift note', value: 'Happy birthday!' },
        { name: '_arrival_date', value: '2026-10-06' },
      ]);

      expect(r.pickupLocation).toBeUndefined();
      expect(iso(r.tourDate)).toBe('2026-10-06');
    });
  });

  describe('text form', () => {
    it('keeps colons inside values', () => {
      // The old split(':', 2) truncated these — six real orders were affected.
      const r = parser.parsePropertiesText('Hora: 16:30\nRecogida: Riad X: Bloc 2');
      expect(r.tourHour).toBe('16:30');
      expect(r.pickupLocation).toBe('Riad X: Bloc 2');
    });
  });

  describe('rejects malformed values', () => {
    it.each([
      ['32/13/2026', 'impossible day and month'],
      ['', 'empty'],
      ['not a date', 'free text'],
    ])('parseDate(%s) returns undefined — %s', (input) => {
      expect(parser.parseDate(input)).toBeUndefined();
    });

    it.each(['99h', '25:00', '12:99', ''])('parseHour(%s) returns undefined', (input) => {
      expect(parser.parseHour(input)).toBeUndefined();
    });

    it('handles an empty or missing property list', () => {
      expect(parser.parseLineItemProperties([])).toEqual({});
      expect(parser.parseLineItemProperties(undefined as any)).toEqual({});
    });
  });

  describe('mapTourType', () => {
    it.each([
      ['Shared', TourType.SHARED],
      ['Compartido', TourType.SHARED],
      ['Private', TourType.PRIVATE],
      ['Privado', TourType.PRIVATE],
    ])('maps %s', (input, expected) => {
      expect(parser.mapTourType(input)).toBe(expected);
    });

    it('returns undefined for anything it does not recognize', () => {
      expect(parser.mapTourType('Deluxe')).toBeUndefined();
      expect(parser.mapTourType(undefined)).toBeUndefined();
    });
  });
});
