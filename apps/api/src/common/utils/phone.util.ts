/**
 * Normalizes a phone number into digits-only E.164 (without leading '+').
 * For 10-digit Colombian mobile numbers starting with '3', prepends '57'.
 */
export function normalizeColombianPhone(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) {
    return '';
  }
  if (digits.length === 10 && digits.startsWith('3')) {
    return `57${digits}`;
  }
  return digits;
}
