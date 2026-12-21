import { PaymentStatus, Reservation } from '../types/hotel';

/**
 * One formula for "what is owed", shared by every screen and by the demo store.
 * The database computes the same thing in `folio()`:
 *
 *   due        = cancelled ? cancellation fee : booking total
 *   balance    = max(0, due - paid)
 *   refund due = max(0, paid - due)
 *
 * `paid` is the net money held (payments minus processed refunds). Amounts are
 * rounded to whole cents so floating point never shows $0.0000001.
 */
export interface Folio {
  dueAUD: number;
  paidAUD: number;
  balanceAUD: number;
  refundDueAUD: number;
}

const cents = (aud: number) => Math.round(aud * 100);

/** A cancelled booking or a confirmed no-show: what is owed is the fee, not the stay (DEC-06). */
export const endedWithFee = (status: Reservation['bookingStatus']): boolean => status === 'cancelled' || status === 'no_show';
const aud = (c: number) => c / 100;

export function computeFolio(res: Pick<Reservation, 'bookingStatus' | 'totalPriceAUD' | 'depositPaidAUD' | 'cancellationFeeAUD'>): Folio {
  const due = cents(endedWithFee(res.bookingStatus) ? res.cancellationFeeAUD ?? 0 : res.totalPriceAUD);
  const paid = cents(res.depositPaidAUD);
  return {
    dueAUD: aud(due),
    paidAUD: aud(paid),
    balanceAUD: aud(Math.max(0, due - paid)),
    refundDueAUD: aud(Math.max(0, paid - due))
  };
}

/** Payment status derived from the same numbers (mirrors `recompute_folio`). */
export function derivePaymentStatus(
  res: Pick<Reservation, 'bookingStatus' | 'totalPriceAUD' | 'depositPaidAUD' | 'cancellationFeeAUD'>,
  refundedAUD = 0
): PaymentStatus {
  const total = cents(res.totalPriceAUD);
  const paid = cents(res.depositPaidAUD);
  if (endedWithFee(res.bookingStatus)) {
    const fee = cents(res.cancellationFeeAUD ?? 0);
    if (fee > 0 && paid >= fee) return 'paid';
    if (fee === 0 && paid === 0 && refundedAUD > 0) return 'refunded';
    return paid > 0 ? 'deposit_paid' : 'pending';
  }
  if (total === 0) return 'pending';
  if (paid >= total) return 'paid';
  return paid > 0 ? 'deposit_paid' : 'pending';
}

/** GST contained in a GST-inclusive amount (1/11), to the cent. */
export const gstIncluded = (amountAUD: number): number => aud(Math.round(cents(amountAUD) / 11));

export type FolioAction =
  | { ok: true }
  | { ok: false; error: string };

/** Rules every payment must pass, in the browser and (again) in the database. */
export function checkPayment(
  res: Parameters<typeof computeFolio>[0],
  amountAUD: number,
  /** Owner only: allow an amount above the balance (kept as credit, refundable). */
  allowAboveBalance = false
): FolioAction {
  if (!Number.isFinite(amountAUD) || amountAUD <= 0) return { ok: false, error: 'Enter a payment amount greater than zero.' };
  if (allowAboveBalance) return { ok: true };
  const { balanceAUD } = computeFolio(res);
  if (balanceAUD <= 0) return { ok: false, error: 'Nothing is owing on this booking.' };
  if (cents(amountAUD) > cents(balanceAUD)) return { ok: false, error: 'That is more than the balance owing.' };
  return { ok: true };
}

export interface CancellationPreview {
  /** Fee that will stand on the booking after this step. */
  feeAUD: number;
  /** Part of the fee covered by money already paid. */
  keptAUD: number;
  /** Fee not yet covered by payments. */
  owingAUD: number;
  /** Paid above the fee that will be refunded now. */
  refundAUD: number;
  /** Paid above the fee that stays held, not refunded. */
  heldAUD: number;
}

/**
 * What the cancel / set-fee dialog shows, using the database's rule: a fee that
 * is already on the booking stays, and a typed amount only counts when there is none.
 */
export function cancellationPreview(
  res: Pick<Reservation, 'depositPaidAUD' | 'cancellationFeeAUD'>,
  typedFeeAUD: number,
  refund: boolean
): CancellationPreview {
  const existing = cents(res.cancellationFeeAUD ?? 0);
  const fee = existing > 0 ? existing : Math.max(0, cents(typedFeeAUD));
  const paid = cents(res.depositPaidAUD);
  const above = Math.max(0, paid - fee);
  return {
    feeAUD: aud(fee),
    keptAUD: aud(Math.min(fee, paid)),
    owingAUD: aud(Math.max(0, fee - paid)),
    refundAUD: aud(refund ? above : 0),
    heldAUD: aud(refund ? 0 : above)
  };
}
