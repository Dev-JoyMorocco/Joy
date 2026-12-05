import { normalizeStoreColor, isStoreColor } from './store-colors';

/**
 * The column used to hold one of ten palette names and now holds a hex code.
 * Both have to be accepted: stores configured before the change still hold a
 * name until the StoreColorsAsHex migration rewrites them, and a browser tab
 * left open across a deploy will still be sending one.
 */
describe('store colour normalisation', () => {
  it.each([
    ['#0ea5e9', '#0ea5e9'],
    ['#0EA5E9', '#0ea5e9'],
    ['0ea5e9', '#0ea5e9'],
    ['#abc', '#aabbcc'],
    ['  #0ea5e9  ', '#0ea5e9'],
  ])('normalises %s to %s', (input, expected) => {
    expect(normalizeStoreColor(input)).toBe(expected);
  });

  it.each([
    ['amber', '#f59e0b'],
    ['emerald', '#10b981'],
    ['Slate', '#64748b'],
  ])('still understands the legacy name %s', (input, expected) => {
    expect(normalizeStoreColor(input)).toBe(expected);
  });

  it.each([null, undefined, ''])('treats %s as no colour chosen', (input) => {
    expect(normalizeStoreColor(input as any)).toBeNull();
    expect(isStoreColor(input)).toBe(true);
  });

  it.each(['red', '#12345', '#gggggg', 'rgb(1,2,3)', '#0ea5e9; background: url(x)'])(
    'rejects %s',
    (input) => {
      expect(normalizeStoreColor(input)).toBeNull();
      expect(isStoreColor(input)).toBe(false);
    },
  );

  it('rejects a value that is not a string', () => {
    expect(isStoreColor(42)).toBe(false);
    expect(isStoreColor({})).toBe(false);
  });
});
