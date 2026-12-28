import { normalizeColombianPhone } from './phone.util';

describe('normalizeColombianPhone', () => {
  it('prepends 57 to 10-digit Colombian mobile numbers', () => {
    expect(normalizeColombianPhone('3001234567')).toBe('573001234567');
    expect(normalizeColombianPhone('311 777 8899')).toBe('573117778899');
  });

  it('keeps existing country code digits and strips formatting', () => {
    expect(normalizeColombianPhone('+57 300 444 5566')).toBe('573004445566');
    expect(normalizeColombianPhone('573001112233')).toBe('573001112233');
  });

  it('returns empty string for non-numeric inputs', () => {
    expect(normalizeColombianPhone('   ')).toBe('');
  });
});
