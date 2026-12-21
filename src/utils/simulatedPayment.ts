/**
 * Fake card charge for the demo checkout. No money moves and no card data leaves
 * the browser. It exists so the payment flow, including a failure, can be shown
 * working end to end. Test numbers follow the usual convention:
 *   4242 4242 4242 4242  succeeds
 *   4000 0000 0000 0002  is declined
 *   anything else with 16 digits that passes the Luhn check succeeds
 */
export type SimulatedChargeResult =
  | { ok: true }
  | { ok: false; reason: 'invalid_card' | 'invalid_expiry' | 'invalid_cvc' | 'declined' };

const luhn = (digits: string): boolean => {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let n = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
  }
  return sum % 10 === 0;
};

export function simulateCardCharge(
  cardNumber: string,
  expiry: string,
  cvc: string,
  now: Date = new Date()
): SimulatedChargeResult {
  const digits = cardNumber.replace(/\s+/g, '');
  if (!/^\d{16}$/.test(digits) || !luhn(digits)) return { ok: false, reason: 'invalid_card' };

  const m = /^(\d{2})\s*\/\s*(\d{2})$/.exec(expiry.trim());
  if (!m) return { ok: false, reason: 'invalid_expiry' };
  const month = Number(m[1]);
  const year = 2000 + Number(m[2]);
  // A card is valid through the last day of its expiry month.
  const validThrough = new Date(year, month, 0, 23, 59, 59);
  if (month < 1 || month > 12 || validThrough < now) return { ok: false, reason: 'invalid_expiry' };

  if (!/^\d{3,4}$/.test(cvc.trim())) return { ok: false, reason: 'invalid_cvc' };

  if (digits === '4000000000000002') return { ok: false, reason: 'declined' };
  return { ok: true };
}
