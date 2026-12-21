import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Property,
  RoomType,
  RoomUnit,
  Reservation,
  HousekeepingTask,
  SeasonalRatePlan,
  UserRole,
  HousekeepingStatus,
  PaymentStatus,
  PaymentEntry
} from '../types/hotel';
import {
  INITIAL_PROPERTIES,
  INITIAL_ROOM_TYPES,
  INITIAL_ROOM_UNITS,
  INITIAL_RESERVATIONS,
  INITIAL_HOUSEKEEPING_TASKS,
  INITIAL_SEASONAL_RATES
} from '../data/mockData';
import { generateRefNumber } from '../utils/formatters';
import { isRoomUnitAvailable, calculateNights } from '../utils/bookingEngine';
import { isSupabaseConfigured } from './supabaseClient';
import * as repo from './hotelRepository';
import { checkPayment, computeFolio, derivePaymentStatus } from '../utils/folio';
import { noShowDueMs } from '../utils/cancellationPolicy';
import { simulateCardCharge } from '../utils/simulatedPayment';
import { reportOperationError } from '../components/common/ErrorToaster';

/**
 * Hotel Management System - application store.
 *
 * TWO MODES
 * ---------
 *   Supabase configured  -> Postgres is the store. Reads come from the
 *                           `` tables, writes go through hotelRepository
 *                           and local state is updated only from what the
 *                           database returns.
 *   Not configured       -> an in-memory demonstration dataset, so the UI can
 *                           still be clicked through offline.
 *
 * BUSINESS DATA IS NEVER WRITTEN TO localStorage IN EITHER MODE.
 *
 * It previously was, which meant reservations existed in exactly one browser:
 * not shared between staff, not shared between devices, and erased by
 * clearing site data. Only genuine per-viewer preferences (dark mode, the
 * selected property) are persisted locally now.
 *
 * Mutations are async because they are round trips. They keep the same
 * `{ success, error }` result shape as before.
 */

/** Per-viewer UI preferences only. No business records. */
const PREFS_KEY = 'hotel_prefs_v1';
/** Keys written by the pre-audit store, which did hold business data. */
const LEGACY_DATA_KEYS = ['sample_pms_data_v1'];

/** Largest nightly base price accepted (AUD); well inside the integer-cents column. */
export const MAX_BASE_PRICE_AUD = 100000;

/** Returns a message if `price` is not an acceptable nightly base price, else null. */
export function validateBasePriceAUD(price: number): string | null {
  if (typeof price !== 'number' || !Number.isFinite(price)) return 'Enter a valid price.';
  if (price <= 0) return 'The nightly price must be more than $0.';
  if (price > MAX_BASE_PRICE_AUD) return `The nightly price cannot be more than $${MAX_BASE_PRICE_AUD.toLocaleString('en-AU')}.`;
  return null;
}

interface Prefs {
  activePropertyId?: string;
  darkMode?: boolean;
}

export interface StoreState {
  properties: Property[];
  activePropertyId: string;
  roomTypes: RoomType[];
  roomUnits: RoomUnit[];
  reservations: Reservation[];
  housekeepingTasks: HousekeepingTask[];
  seasonalRates: SeasonalRatePlan[];
  activeRole: UserRole;
  darkMode: boolean;
}

export interface MutationResult {
  success: boolean;
  error?: string;
}

function readPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? (JSON.parse(raw) as Prefs) : {};
  } catch {
    return {};
  }
}

function writePrefs(p: Prefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    /* private mode - preferences simply will not persist */
  }
}

/** Removes business records left behind by the previous implementation. */
function purgeLegacyData(): void {
  try {
    LEGACY_DATA_KEYS.forEach(k => localStorage.removeItem(k));
  } catch {
    /* ignore */
  }
}

/** The offline demonstration dataset. Memory only. */
function seedState(prefs: Prefs): StoreState {
  return {
    properties: INITIAL_PROPERTIES,
    activePropertyId: prefs.activePropertyId || INITIAL_PROPERTIES[0].id,
    roomTypes: INITIAL_ROOM_TYPES,
    roomUnits: INITIAL_ROOM_UNITS,
    reservations: INITIAL_RESERVATIONS,
    housekeepingTasks: INITIAL_HOUSEKEEPING_TASKS,
    seasonalRates: INITIAL_SEASONAL_RATES,
    activeRole: 'admin',
    darkMode: prefs.darkMode ?? false
  };
}

/** Empty shell used while the first remote load is in flight. */
function emptyState(prefs: Prefs): StoreState {
  return {
    properties: [],
    activePropertyId: prefs.activePropertyId || '',
    roomTypes: [],
    roomUnits: [],
    reservations: [],
    housekeepingTasks: [],
    seasonalRates: [],
    activeRole: 'admin',
    darkMode: prefs.darkMode ?? false
  };
}

export function useHotelStore() {
  const remote = isSupabaseConfigured;

  const [state, setState] = useState<StoreState>(() => {
    purgeLegacyData();
    const prefs = readPrefs();
    return remote ? emptyState(prefs) : seedState(prefs);
  });

  /** True while the first remote load is in flight. */
  const [loading, setLoading] = useState<boolean>(remote);
  const [loadError, setLoadError] = useState<string | null>(null);

  /**
   * Synchronous mirrors of the inventory-bearing slices.
   *
   * React batches state updates, so two booking attempts in one tick would
   * otherwise both validate against the same pre-update snapshot. These refs
   * advance the moment a room is claimed.
   */
  const reservationsRef = useRef<Reservation[]>(state.reservations);
  const roomUnitsRef = useRef<RoomUnit[]>(state.roomUnits);

  useEffect(() => {
    reservationsRef.current = state.reservations;
    roomUnitsRef.current = state.roomUnits;
  }, [state.reservations, state.roomUnits]);

  // ---- Remote load -------------------------------------------------------

  const refresh = useCallback(async (): Promise<MutationResult> => {
    if (!remote) return { success: true };

    try {
      const snap = await repo.loadSnapshot();
      setState(prev => {
        const activePropertyId =
          snap.properties.some(p => p.id === prev.activePropertyId) && prev.activePropertyId
            ? prev.activePropertyId
            : snap.properties[0]?.id ?? '';
        return {
          ...prev,
          properties: snap.properties,
          roomTypes: snap.roomTypes,
          roomUnits: snap.roomUnits,
          reservations: snap.reservations,
          activePropertyId
        };
      });
      reservationsRef.current = snap.reservations;
      roomUnitsRef.current = snap.roomUnits;
      setLoadError(null);
      return { success: true };
    } catch (err: any) {
      const message = err?.message || 'Could not load data from the database.';
      setLoadError(message);
      return { success: false, error: message };
    }
  }, [remote]);

  useEffect(() => {
    if (!remote) return;
    let cancelled = false;
    (async () => {
      await refresh();
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [remote, refresh]);

  // ---- Preferences -------------------------------------------------------

  useEffect(() => {
    writePrefs({ activePropertyId: state.activePropertyId, darkMode: state.darkMode });
  }, [state.activePropertyId, state.darkMode]);

  useEffect(() => {
    const root = document.documentElement;
    if (state.darkMode) {
      root.classList.add('dark');
      root.classList.remove('light');
    } else {
      root.classList.remove('dark');
      root.classList.add('light');
    }
  }, [state.darkMode]);

  const setActivePropertyId = (id: string) => setState(prev => ({ ...prev, activePropertyId: id }));
  const setActiveRole = (role: UserRole) => setState(prev => ({ ...prev, activeRole: role }));
  const toggleDarkMode = () => setState(prev => ({ ...prev, darkMode: !prev.darkMode }));

  /**
   * Restores the demonstration dataset.
   *
   * Local mode only. In remote mode the database is the record and this would
   * have to delete real rows, so it refuses instead.
   */
  const resetToDefaultData = (): MutationResult => {
    if (remote) {
      // B35: callers used to drop this result, so pressing "reset" against the
      // database did nothing visible. Tell the user why, here, whoever calls it.
      const error = 'Seed data cannot be restored while the database is connected.';
      reportOperationError(error);
      return { success: false, error };
    }
    setState(prev => ({
      ...seedState({ activePropertyId: prev.activePropertyId, darkMode: prev.darkMode }),
      activeRole: prev.activeRole
    }));
    return { success: true };
  };

  // ---- Helpers -----------------------------------------------------------

  /** Replaces one reservation in state and in the synchronous mirror. */
  const mergeReservation = (next: Reservation) => {
    const apply = (list: Reservation[]) => {
      const idx = list.findIndex(r => r.id === next.id);
      if (idx === -1) return [next, ...list];
      const copy = list.slice();
      copy[idx] = next;
      return copy;
    };
    reservationsRef.current = apply(reservationsRef.current);
    setState(prev => ({ ...prev, reservations: apply(prev.reservations) }));
  };

  const mergeRoomUnit = (next: RoomUnit) => {
    const apply = (list: RoomUnit[]) => list.map(u => (u.id === next.id ? next : u));
    roomUnitsRef.current = apply(roomUnitsRef.current);
    setState(prev => ({ ...prev, roomUnits: apply(prev.roomUnits) }));
  };

  // organisation_id for a payment is resolved from the reservation row inside
  // repo.recordPaymentRemote; pass '' to request that lookup.

  // ---- Reservations ------------------------------------------------------

  const createReservation = async (
    newResData: Omit<Reservation, 'id' | 'referenceNumber' | 'createdAt' | 'totalNights'>,
    opts: { extrasAUD?: number; extraCodes?: string[]; idempotencyKey?: string } = {}
  ): Promise<{ success: boolean; reservation?: Reservation; manageToken?: string; error?: string }> => {
    const totalNights = calculateNights(newResData.checkInDate, newResData.checkOutDate);
    if (totalNights <= 0) {
      return { success: false, error: 'Check-out date must be after check-in date.' };
    }

    // ---- Remote: the database validates, prices and serialises ----
    if (remote) {
      const result = await repo.createReservationRemote({
        propertyId: newResData.propertyId,
        roomTypeId: newResData.roomTypeId,
        checkInDate: newResData.checkInDate,
        checkOutDate: newResData.checkOutDate,
        adults: newResData.guestCount.adults,
        children: newResData.guestCount.children,
        guestName: newResData.guestName,
        guestEmail: newResData.guestEmail,
        guestPhone: newResData.guestPhone,
        totalPriceAUD: newResData.totalPriceAUD,
        source: newResData.bookingSource,
        specialRequests: newResData.specialRequests,
        extrasAUD: opts.extrasAUD,
        extraCodes: opts.extraCodes,
        idempotencyKey: opts.idempotencyKey
      });

      if (!result.success) return result;
      if (result.reservation) {
        mergeReservation(result.reservation);
      } else {
        await refresh();
      }

      // The RPC creates an unassigned 'confirmed' booking. A walk-in (staff
      // supplied a room, checked in, paid) needs those steps applied too;
      // report any step that fails instead of claiming success.
      const created = result.reservation;
      const wantsWalkIn = !!newResData.roomUnitId || newResData.bookingStatus === 'checked_in';
      if (wantsWalkIn && created) {
        const patch: Partial<Reservation> = {};
        if (newResData.roomUnitId) patch.roomUnitId = newResData.roomUnitId;
        if (newResData.bookingStatus === 'checked_in') {
          patch.bookingStatus = 'checked_in';
          patch.checkedInAt = newResData.checkedInAt ?? new Date().toISOString();
        }
        const step = await updateReservation(created.id, patch);
        if (!step.success) {
          return {
            success: false,
            error: `Booking ${created.referenceNumber} was created but the room assignment / check-in failed: ${step.error}`
          };
        }
        if (newResData.depositPaidAUD > 0) {
          const pay = await repo.recordPaymentRemote(created.id, newResData.depositPaidAUD, 'manual');
          if (!pay.success) {
            return {
              success: false,
              error: `Booking ${created.referenceNumber} was created and checked in but the payment was not recorded: ${pay.error}`
            };
          }
          const fresh = await repo.refetchReservation(created.id);
          if (fresh) mergeReservation(fresh);
        }
        return { success: true, reservation: reservationsRef.current.find(r => r.id === created.id) ?? created };
      }
      return result;
    }

    // ---- Local demonstration mode ----
    const reservation: Reservation = {
      ...newResData,
      id: `res_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      referenceNumber: generateRefNumber(),
      totalNights,
      createdAt: new Date().toISOString()
    };

    const isAvail = isRoomUnitAvailable(
      newResData.roomUnitId,
      newResData.checkInDate,
      newResData.checkOutDate,
      reservationsRef.current,
      undefined,
      roomUnitsRef.current
    );

    if (!isAvail) {
      return {
        success: false,
        error: 'The selected physical room unit is no longer available for these dates.'
      };
    }

    reservationsRef.current = [reservation, ...reservationsRef.current];
    setState(prev => ({ ...prev, reservations: [reservation, ...prev.reservations] }));
    return { success: true, reservation };
  };

  const updateReservation = async (
    resId: string,
    updates: Partial<Reservation>
  ): Promise<MutationResult> => {
    const existing = reservationsRef.current.find(r => r.id === resId);
    if (!existing) return { success: false, error: 'Reservation not found.' };

    // `??` rather than `||`: with `||`, clearing a room assignment ('') fell
    // back to the existing value, so a room could never be unassigned.
    const targetUnitId = updates.roomUnitId ?? existing.roomUnitId;
    const targetCheckIn = updates.checkInDate ?? existing.checkInDate;
    const targetCheckOut = updates.checkOutDate ?? existing.checkOutDate;

    const nights = calculateNights(targetCheckIn, targetCheckOut);
    const datesChanged =
      targetCheckIn !== existing.checkInDate || targetCheckOut !== existing.checkOutDate;
    const unitChanged = targetUnitId !== existing.roomUnitId;

    if (datesChanged && nights <= 0) {
      return { success: false, error: 'Check-out date must be after check-in date.' };
    }

    // B24: moving a booking to a room of another type must move its room type too.
    if (unitChanged && targetUnitId) {
      const targetUnit = roomUnitsRef.current.find(u => u.id === targetUnitId);
      if (targetUnit && targetUnit.roomTypeId !== existing.roomTypeId) {
        updates = { ...updates, roomTypeId: targetUnit.roomTypeId };
      }
    }

    if (remote) {
      const result = await repo.updateReservationRemote(resId, {
        roomTypeId: updates.roomTypeId,
        roomUnitId: updates.roomUnitId,
        checkInDate: updates.checkInDate,
        checkOutDate: updates.checkOutDate,
        bookingStatus: updates.bookingStatus,
        paymentStatus: updates.paymentStatus,
        checkedInAt: updates.checkedInAt,
        checkedOutAt: updates.checkedOutAt,
        specialRequests: updates.specialRequests,
        notes: updates.notes
      });
      if (!result.success) return result;
      if (result.reservation) mergeReservation(result.reservation);
      return { success: true };
    }

    // Local mode re-checks inventory itself; remotely the exclusion
    // constraint does it.
    if ((unitChanged || datesChanged) && targetUnitId) {
      const isAvail = isRoomUnitAvailable(
        targetUnitId,
        targetCheckIn,
        targetCheckOut,
        reservationsRef.current,
        resId,
        roomUnitsRef.current
      );
      if (!isAvail) {
        return { success: false, error: 'Target room is already occupied during these dates.' };
      }
    }

    const apply = (r: Reservation): Reservation => ({ ...r, ...updates, totalNights: nights });
    reservationsRef.current = reservationsRef.current.map(r => (r.id === resId ? apply(r) : r));
    setState(prev => ({
      ...prev,
      reservations: prev.reservations.map(r => (r.id === resId ? apply(r) : r))
    }));
    return { success: true };
  };

  /**
   * Demo mode only: the money fields after a cancellation, using the same
   * formulas the database uses. Online the database does this from the ledger.
   */
  const moneyAfterCancellation = (res: Reservation, input: repo.CancellationInput, status: 'cancelled' | 'no_show' = 'cancelled'): Partial<Reservation> => {
    const fee = input.feeAUD > 0 ? input.feeAUD : res.cancellationFeeAUD ?? 0;
    const heldAboveFee = Math.max(0, res.depositPaidAUD - fee);
    const refunded = input.refund ? heldAboveFee : 0;
    const next = { ...res, bookingStatus: status, cancellationFeeAUD: fee, depositPaidAUD: res.depositPaidAUD - refunded };
    return {
      cancellationFeeAUD: fee,
      depositPaidAUD: next.depositPaidAUD,
      paymentStatus: derivePaymentStatus(next, refunded)
    };
  };

  /**
   * Cancels a reservation and releases the room it was holding.
   *
   * Staff pass the fee they are keeping and whether to refund the rest; the
   * database stores both and issues the invoice. A guest cancelling their own
   * booking passes nothing: no fee is charged and staff apply any fee after.
   */
  const cancelReservation = async (
    resId: string,
    input: repo.CancellationInput = { feeAUD: 0, refund: false }
  ): Promise<MutationResult> => {
    const existing = reservationsRef.current.find(r => r.id === resId);
    if (!existing) return { success: false, error: 'Reservation not found.' };
    if (existing.bookingStatus === 'cancelled' || existing.bookingStatus === 'no_show') return { success: true };
    if (existing.bookingStatus === 'checked_out') {
      return { success: false, error: 'A completed stay cannot be cancelled.' };
    }
    if (input.feeAUD < 0 || input.feeAUD > existing.totalPriceAUD) {
      return { success: false, error: 'The cancellation fee cannot be negative or more than the booking total.' };
    }

    const wasOccupied = existing.bookingStatus === 'checked_in';

    if (remote) {
      const result = await repo.cancelReservationRemote(resId, input);
      if (!result.success) return result;
      const fresh = await repo.refetchReservation(resId);
      if (fresh) mergeReservation(fresh);
    } else {
      const result = await updateReservation(resId, {
        bookingStatus: 'cancelled',
        cancelledAt: new Date().toISOString(),
        ...moneyAfterCancellation(existing, input)
      });
      if (!result.success) return result;
    }

    if (wasOccupied && existing.roomUnitId) {
      await updateRoomUnitStatus(
        existing.roomUnitId,
        'dirty',
        'Stay cancelled after check-in - inspection required'
      );
    }
    return { success: true };
  };

  /** Staff: set the fee / refund on a booking the guest already cancelled. */
  const applyCancellation = async (
    resId: string,
    input: repo.CancellationInput
  ): Promise<MutationResult> => {
    const existing = reservationsRef.current.find(r => r.id === resId);
    if (!existing) return { success: false, error: 'Reservation not found.' };
    if (existing.bookingStatus !== 'cancelled') return { success: false, error: 'The booking must be cancelled first.' };
    if ((existing.cancellationFeeAUD ?? 0) > 0 && input.feeAUD > 0) {
      return { success: false, error: 'A cancellation fee has already been recorded for this booking.' };
    }
    if (input.feeAUD < 0 || input.feeAUD > existing.totalPriceAUD) {
      return { success: false, error: 'The cancellation fee cannot be negative or more than the booking total.' };
    }
    if (remote) {
      const result = await repo.applyCancellationRemote(resId, input);
      if (!result.success) return result;
      const fresh = await repo.refetchReservation(resId);
      if (fresh) mergeReservation(fresh);
      return { success: true };
    }
    return updateReservation(resId, moneyAfterCancellation(existing, input));
  };

  /** Manager or owner: remove the fee from a cancelled or no-show booking, with a reason (the owner sees it in the log). */
  const waiveCancellationFee = async (resId: string, reason: string): Promise<MutationResult> => {
    const existing = reservationsRef.current.find(r => r.id === resId);
    if (!existing) return { success: false, error: 'Reservation not found.' };
    if (existing.bookingStatus !== 'cancelled' && existing.bookingStatus !== 'no_show') {
      return { success: false, error: 'A fee can be waived only on a cancelled or no-show booking.' };
    }
    if ((existing.cancellationFeeAUD ?? 0) <= 0) return { success: false, error: 'There is no cancellation fee left to waive.' };
    if (!reason.trim()) return { success: false, error: 'Please give a reason.' };
    if (remote) {
      const result = await repo.waiveCancellationFeeRemote(resId, reason.trim());
      if (!result.success) return result;
      const fresh = await repo.refetchReservation(resId);
      if (fresh) mergeReservation(fresh);
      return { success: true };
    }
    return updateReservation(resId, { cancellationFeeAUD: 0 });
  };

  /**
   * Manager or owner: confirm a no-show. Allowed once the hotel's check-out time on the day after
   * arrival has passed and the guest has not checked in (DEC-06). The stay is released, the fee is
   * saved and invoiced, and the rest may be refunded.
   */
  const markNoShow = async (
    resId: string,
    input: repo.CancellationInput
  ): Promise<MutationResult> => {
    const existing = reservationsRef.current.find(r => r.id === resId);
    if (!existing) return { success: false, error: 'Reservation not found.' };
    if (existing.bookingStatus !== 'confirmed') {
      return { success: false, error: 'Only a booking that has not checked in can be marked as a no-show.' };
    }
    const prop = state.properties.find(p => p.id === existing.propertyId);
    if (prop && Date.now() < noShowDueMs(existing.checkInDate, prop)) {
      return { success: false, error: 'A no-show can be confirmed only after check-out time on the day after arrival.' };
    }
    if (input.feeAUD < 0 || input.feeAUD > existing.totalPriceAUD) {
      return { success: false, error: 'The cancellation fee cannot be negative or more than the booking total.' };
    }
    if (remote) {
      const result = await repo.markNoShowRemote(resId, input);
      if (!result.success) return result;
      const fresh = await repo.refetchReservation(resId);
      if (fresh) mergeReservation(fresh);
      return { success: true };
    }
    return updateReservation(resId, { bookingStatus: 'no_show', ...moneyAfterCancellation(existing, input, 'no_show') });
  };

  const checkInGuest = async (resId: string, assignedUnitId?: string): Promise<MutationResult> => {
    const res = reservationsRef.current.find(r => r.id === resId);
    if (!res) return { success: false, error: 'Reservation not found.' };
    if (res.bookingStatus === 'cancelled') {
      return { success: false, error: 'A cancelled reservation cannot be checked in.' };
    }
    if (res.bookingStatus === 'checked_in') return { success: true };

    const unitId = assignedUnitId || res.roomUnitId;
    if (!unitId) {
      return { success: false, error: 'Assign a physical room before checking the guest in.' };
    }

    // Room status is intentionally NOT changed: occupancy comes from the
    // reservation, `RoomUnit.status` is the housekeeping state.
    return updateReservation(resId, {
      roomUnitId: unitId,
      bookingStatus: 'checked_in',
      checkedInAt: new Date().toISOString()
    });
  };

  /**
   * Checks a guest out and flags the room for a departure clean.
   *
   * Payment status is deliberately NOT forced to 'paid'. Settlement is
   * recorded through `recordPayment`; remotely it is derived from the payment
   * ledger by a trigger.
   */
  /**
   * Checks a guest out. DEC-04: with a balance owing the desk collects first; a manager or owner may
   * approve it with a reason, and the booking then stays in "amounts owed". Without that approval the
   * result says so (needsBalanceDecision) and nothing changes, so the screen can ask what to do.
   * Online the database enforces the same rule by role (check_out).
   */
  const checkOutGuest = async (
    resId: string,
    opts: { approveReason?: string } = {}
  ): Promise<{ success: boolean; error?: string; outstandingAUD?: number; needsBalanceDecision?: boolean; silent?: boolean }> => {
    const res = reservationsRef.current.find(r => r.id === resId);
    if (!res) return { success: false, error: 'Reservation not found.' };
    if (res.bookingStatus !== 'checked_in') {
      return { success: false, error: 'Only an in-house guest can be checked out.' };
    }

    const outstandingAUD = computeFolio(res).balanceAUD;
    const reason = opts.approveReason?.trim();
    if (outstandingAUD > 0 && !reason) {
      return {
        success: false,
        error: 'A balance is still owing. Collect it first, or ask a manager or owner to approve the check-out.',
        outstandingAUD,
        needsBalanceDecision: true,
        silent: true
      };
    }

    if (remote) {
      const result = await repo.checkOutRemote(resId, reason);
      if (!result.success) return result;
      const fresh = await repo.refetchReservation(resId);
      if (fresh) mergeReservation(fresh);
    } else {
      const result = await updateReservation(resId, {
        bookingStatus: 'checked_out',
        checkedOutAt: new Date().toISOString()
      });
      if (!result.success) return result;
    }

    if (res.roomUnitId) {
      await updateRoomUnitStatus(
        res.roomUnitId,
        'dirty',
        'Guest checked out - pending housekeeping departure clean'
      );
    }

    return { success: true, outstandingAUD };
  };

  /**
   * Records a payment.
   *
   * Online this adds a ledger row through the database function; the database
   * checks the amount against the balance owing and derives the booking's paid
   * total and status. In demo mode the same rule and formulas run locally.
   * No payment provider is configured, so this does not move money.
   */
  const recordPayment = async (
    resId: string,
    amountAUD: number,
    method: string = 'card',
    /** Owner only: above the balance, with a reason (DEC-04). The excess stays as credit. */
    opts: { allowAboveBalance?: boolean; reason?: string } = {}
  ): Promise<MutationResult> => {
    const res = reservationsRef.current.find(r => r.id === resId);
    if (!res) return { success: false, error: 'Reservation not found.' };
    const check = checkPayment(res, amountAUD, opts.allowAboveBalance);
    if (!check.ok) return { success: false, error: check.error };
    if (opts.allowAboveBalance && !opts.reason?.trim()) return { success: false, error: 'Please give a reason.' };

    if (remote) {
      const result = await repo.recordPaymentRemote(resId, amountAUD, method, opts);
      if (!result.success) return result;
      const fresh = await repo.refetchReservation(resId);
      if (fresh) mergeReservation(fresh);
      return { success: true };
    }

    const paid = Math.round((res.depositPaidAUD + amountAUD) * 100) / 100;
    const entry: PaymentEntry = {
      id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      at: new Date().toISOString(), amountAUD, method, simulated: false, status: 'succeeded',
      note: opts.allowAboveBalance ? `Above balance, owner approved: ${opts.reason!.trim()}` : undefined
    };
    return updateReservation(resId, {
      depositPaidAUD: paid,
      paymentStatus: derivePaymentStatus({ ...res, depositPaidAUD: paid }),
      payments: [...(res.payments ?? []), entry]
    });
  };

  /**
   * Manager or owner: return money held above what is owed (an overpayment the owner allowed).
   * Online the database does it against the original payments (refund_credit).
   */
  const refundCredit = async (resId: string, amountAUD: number | null, reason: string): Promise<MutationResult> => {
    const res = reservationsRef.current.find(r => r.id === resId);
    if (!res) return { success: false, error: 'Reservation not found.' };
    if (!reason.trim()) return { success: false, error: 'Please give a reason.' };
    const credit = computeFolio(res).refundDueAUD;
    if (credit <= 0) return { success: false, error: 'There is no credit to refund on this booking.' };
    const amount = amountAUD ?? credit;
    if (!(amount > 0) || amount > credit) return { success: false, error: 'That is more than the credit held for this booking.' };

    if (remote) {
      const result = await repo.refundCreditRemote(resId, amountAUD, reason.trim());
      if (!result.success) return result;
      const fresh = await repo.refetchReservation(resId);
      if (fresh) mergeReservation(fresh);
      return { success: true };
    }
    const paid = Math.round((res.depositPaidAUD - amount) * 100) / 100;
    const entry: PaymentEntry = {
      id: `ref_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      at: new Date().toISOString(), amountAUD: -amount, method: 'Refund', simulated: false, status: 'succeeded', note: reason.trim()
    };
    return updateReservation(resId, {
      depositPaidAUD: paid,
      paymentStatus: derivePaymentStatus({ ...res, depositPaidAUD: paid }),
      payments: [...(res.payments ?? []), entry]
    });
  };

  // ---- Day-end cash (manager / owner) -------------------------------------
  // Offline demo only: closes live in memory. Online they are rows in day_closes.
  const demoDayCloses = useRef<Map<string, repo.DayClose>>(new Map());

  /** Cash expected for a business date: cash payments that day, in the hotel's time zone. */
  const getDayCashExpected = async (propertyId: string, date: string): Promise<{ success: boolean; expectedAUD?: number; error?: string }> => {
    if (remote) return repo.dayCashExpectedRemote(propertyId, date);
    const prop = state.properties.find(p => p.id === propertyId);
    const tz = prop?.timeZone ?? 'Australia/Sydney';
    const day = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(iso));
    const total = reservationsRef.current
      .filter(r => r.propertyId === propertyId)
      .flatMap(r => r.payments ?? [])
      .filter(p => p.status === 'succeeded' && !p.simulated && p.method.toLowerCase() === 'cash' && day(p.at) === date)
      .reduce((a, p) => a + p.amountAUD, 0);
    return { success: true, expectedAUD: Math.round(total * 100) / 100 };
  };

  const getDayClose = async (propertyId: string, date: string): Promise<repo.DayClose | null> =>
    remote ? repo.fetchDayCloseRemote(propertyId, date) : demoDayCloses.current.get(`${propertyId}|${date}`) ?? null;

  const closeDay = async (propertyId: string, date: string, countedAUD: number, note?: string): Promise<MutationResult> => {
    if (!(countedAUD >= 0)) return { success: false, error: 'Enter the counted cash as zero or more.' };
    if (remote) return repo.closeDayRemote(propertyId, date, countedAUD, note);
    const key = `${propertyId}|${date}`;
    if (demoDayCloses.current.has(key)) return { success: false, error: 'This day has already been closed.' };
    const exp = await getDayCashExpected(propertyId, date);
    const expected = exp.expectedAUD ?? 0;
    if (Math.round(countedAUD * 100) !== Math.round(expected * 100) && !note?.trim()) {
      return { success: false, error: 'The count differs from the expected cash. Add a note to close the day.' };
    }
    demoDayCloses.current.set(key, {
      date, expectedAUD: expected, countedAUD, differenceAUD: Math.round((countedAUD - expected) * 100) / 100, note: note?.trim() || undefined
    });
    return { success: true };
  };

  /**
   * Demo checkout: a FAKE card charge, offline store only. It counts toward the folio
   * like a real payment but is stored and shown as simulated, and a declined card is
   * kept as a failed attempt. Refused against the database: there a guest cannot write
   * payments, and a fake one must never be recorded on a real booking.
   */
  const simulatePayment = async (
    resId: string,
    amountAUD: number,
    card: { number: string; expiry: string; cvc: string }
  ): Promise<{ success: boolean; reservation?: Reservation; error?: string; reason?: string }> => {
    if (remote) return { success: false, error: 'Simulated payments are only available in demo mode.' };
    const res = reservationsRef.current.find(r => r.id === resId);
    if (!res) return { success: false, error: 'Reservation not found.' };
    const check = checkPayment(res, amountAUD);
    if (!check.ok) return { success: false, error: check.error };

    const charge = simulateCardCharge(card.number, card.expiry, card.cvc);
    // A card that fails basic validation is never "sent": nothing is recorded.
    if (!charge.ok && charge.reason !== 'declined') return { success: false, reason: charge.reason, error: charge.reason };

    const entry: PaymentEntry = {
      id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      at: new Date().toISOString(), amountAUD, method: 'Card (simulated)', simulated: true,
      status: charge.ok ? 'succeeded' : 'failed', note: charge.ok ? undefined : 'declined'
    };
    const paid = charge.ok ? Math.round((res.depositPaidAUD + amountAUD) * 100) / 100 : res.depositPaidAUD;
    const updated: Partial<Reservation> = {
      depositPaidAUD: paid,
      paymentStatus: derivePaymentStatus({ ...res, depositPaidAUD: paid }),
      payments: [...(res.payments ?? []), entry]
    };
    const r = await updateReservation(resId, updated);
    if (!r.success) return { success: false, error: r.error };
    const reservation = { ...res, ...updated } as Reservation;
    return charge.ok ? { success: true, reservation } : { success: false, reservation, reason: 'declined', error: 'declined' };
  };

  /** Settle Balance: one payment for exactly what is owing. */
  const settleBalance = async (resId: string, method: string = 'manual'): Promise<MutationResult> => {
    const res = reservationsRef.current.find(r => r.id === resId);
    if (!res) return { success: false, error: 'Reservation not found.' };
    const { balanceAUD } = computeFolio(res);
    if (balanceAUD <= 0) return { success: false, error: 'Nothing is owing on this booking.' };
    return recordPayment(resId, balanceAUD, method);
  };

  // ---- Rooms -------------------------------------------------------------

  const updateRoomUnitStatus = async (
    unitId: string,
    status: HousekeepingStatus,
    notes?: string
  ): Promise<MutationResult> => {
    if (remote) {
      const result = await repo.updateRoomUnitStatusRemote(unitId, status, notes);
      if (!result.success) return result;
      if (result.roomUnit) mergeRoomUnit(result.roomUnit);
      return { success: true };
    }

    const apply = (u: RoomUnit): RoomUnit => ({
      ...u,
      status,
      notes: notes !== undefined ? notes : u.notes,
      lastCleanedAt:
        status === 'clean' || status === 'inspected' ? new Date().toISOString() : u.lastCleanedAt
    });

    roomUnitsRef.current = roomUnitsRef.current.map(u => (u.id === unitId ? apply(u) : u));
    setState(prev => ({
      ...prev,
      roomUnits: prev.roomUnits.map(u => (u.id === unitId ? apply(u) : u))
    }));
    return { success: true };
  };

  const addRoomUnit = async (newUnit: Omit<RoomUnit, 'id'>): Promise<MutationResult> => {
    // B25: reject a duplicate room number up front (the database enforces the
    // same rule per property; this also covers the offline demo store).
    const wanted = newUnit.roomNumber.trim().toLowerCase();
    if (!wanted) return { success: false, error: 'Enter a room number.' };
    if (roomUnitsRef.current.some(u => u.propertyId === newUnit.propertyId && u.roomNumber.trim().toLowerCase() === wanted)) {
      return { success: false, error: `Room ${newUnit.roomNumber.trim()} already exists at this property.` };
    }
    newUnit = { ...newUnit, roomNumber: newUnit.roomNumber.trim() };

    if (remote) {
      const result = await repo.addRoomUnitRemote(newUnit);
      if (!result.success) return result;
      if (result.roomUnit) {
        const created = result.roomUnit;
        roomUnitsRef.current = [...roomUnitsRef.current, created];
        setState(prev => ({ ...prev, roomUnits: [...prev.roomUnits, created] }));
      }
      return { success: true };
    }

    const unit: RoomUnit = { ...newUnit, id: `ru_${Date.now()}` };
    roomUnitsRef.current = [...roomUnitsRef.current, unit];
    setState(prev => ({ ...prev, roomUnits: [...prev.roomUnits, unit] }));
    return { success: true };
  };

  const updateRoomTypePrice = async (
    roomTypeId: string,
    newPriceAUD: number
  ): Promise<MutationResult> => {
    // B25: a base price must be a real, positive amount. The database also
    // rejects <= 0, but the offline demo store would otherwise accept 0, a
    // negative number or NaN, and a huge value overflows the integer cents column.
    const priceError = validateBasePriceAUD(newPriceAUD);
    if (priceError) return { success: false, error: priceError };

    if (remote) {
      const result = await repo.updateRoomTypePriceRemote(roomTypeId, newPriceAUD);
      if (!result.success) return result;
    }
    setState(prev => ({
      ...prev,
      roomTypes: prev.roomTypes.map(rt =>
        rt.id === roomTypeId ? { ...rt, basePriceAUD: newPriceAUD } : rt
      )
    }));
    return { success: true };
  };

  const activeProperty =
    state.properties.find(p => p.id === state.activePropertyId) || state.properties[0];

  /**
   * B15: many call sites ignore the `{ success, error }` result, so a failed
   * save looked like a success. Every failed mutation now also raises a toast.
   * (createReservation is excluded: the booking wizard shows its own message.)
   */
  const withErrorToast = <A extends unknown[], R extends { success: boolean; error?: string }>(
    fn: (...args: A) => Promise<R>
  ) => async (...args: A): Promise<R> => {
    let result: R;
    try {
      result = await fn(...args);
    } catch (err) {
      reportOperationError(err instanceof Error ? err.message : 'Operation failed.');
      throw err;
    }
    // Silent results (for example, asking what to do about a balance) are shown by the screen itself.
    if (!result.success && !(result as { silent?: boolean }).silent) reportOperationError(result.error || 'Operation failed.');
    return result;
  };

  return {
    state,
    activeProperty,
    /** True while the first remote load is in flight. */
    loading,
    /** Set when the remote load failed; the UI should surface it. */
    loadError,
    /** True when Postgres is the store rather than the offline dataset. */
    isRemote: remote,
    refresh,
    setActivePropertyId,
    setActiveRole,
    toggleDarkMode,
    resetToDefaultData,
    createReservation,
    updateReservation: withErrorToast(updateReservation),
    cancelReservation: withErrorToast(cancelReservation),
    checkInGuest: withErrorToast(checkInGuest),
    checkOutGuest: withErrorToast(checkOutGuest),
    recordPayment: withErrorToast(recordPayment),
    refundCredit: withErrorToast(refundCredit),
    getDayCashExpected,
    getDayClose,
    closeDay: withErrorToast(closeDay),
    simulatePayment,
    settleBalance: withErrorToast(settleBalance),
    applyCancellation: withErrorToast(applyCancellation),
    waiveCancellationFee: withErrorToast(waiveCancellationFee),
    markNoShow: withErrorToast(markNoShow),
    updateRoomUnitStatus: withErrorToast(updateRoomUnitStatus),
    addRoomUnit: withErrorToast(addRoomUnit),
    updateRoomTypePrice: withErrorToast(updateRoomTypePrice)
  };
}
