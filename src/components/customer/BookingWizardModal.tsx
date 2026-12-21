import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Property, RoomType, OptionalService, Reservation } from '../../types/hotel';
import { OPTIONAL_SERVICES } from '../../data/mockData';
import { formatAUD, formatDateAU } from '../../utils/formatters';
import { priceStayForRoomType, getAvailableRoomUnits, calculateNights } from '../../utils/bookingEngine';
import { useHotelStore } from '../../services/store';
import { useAuth } from '../../services/authContext';
import { isSupabaseConfigured } from '../../services/supabaseClient';
import { listExtrasRemote } from '../../services/hotelRepository';
import {
  getLocalizedOptionalServiceDescription,
  getLocalizedOptionalServiceName,
  getLocalizedRoomName,
  getLocalizedStatus
} from '../../utils/localization';
import { 
  X, 
  Check, 
  ShieldCheck, 
  CreditCard, 
  Clock, 
  Printer, 
  ArrowRight, 
  ArrowLeft,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';

interface BookingWizardModalProps {
  property: Property;
  initialRoomType: RoomType;
  initialCheckIn: string;
  initialCheckOut: string;
  initialAdults: number;
  initialChildren: number;
  store: ReturnType<typeof useHotelStore>;
  onClose: () => void;
  onBookingCompleted?: (res: Reservation) => void;
}

export const BookingWizardModal: React.FC<BookingWizardModalProps> = ({
  property,
  initialRoomType,
  initialCheckIn,
  initialCheckOut,
  initialAdults,
  initialChildren,
  store,
  onClose,
  onBookingCompleted
}) => {
  const { t } = useTranslation();
  const { customerUser } = useAuth();
  const { state, createReservation, simulatePayment } = store;

  // Wizard Step: 1 = Dates/Guests, 2 = Room, 3 = Services, 4 = Guest Details, 5 = Review & Tax Breakdown, 6 = Payment, 7 = Confirmation
  const [step, setStep] = useState<number>(3);
  const [selectedRoomType] = useState<RoomType>(initialRoomType);
  const [checkInDate] = useState<string>(initialCheckIn);
  const [checkOutDate] = useState<string>(initialCheckOut);
  const [adults] = useState<number>(initialAdults);
  const [children] = useState<number>(initialChildren);

  const [selectedServices, setSelectedServices] = useState<OptionalService[]>([]);
  // The hotel's own price list when there is a database; the built-in demo list otherwise.
  const [serviceList, setServiceList] = useState<OptionalService[]>(isSupabaseConfigured ? [] : OPTIONAL_SERVICES);
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let live = true;
    listExtrasRemote(property.id)
      .then(list => { if (live) setServiceList(list); })
      .catch(() => { if (live) setServiceList([]); });
    return () => { live = false; };
  }, [property.id]);
  
  // Contact details
  const [guestName, setGuestName] = useState<string>(customerUser?.name ?? '');
  const [guestEmail, setGuestEmail] = useState<string>(customerUser?.email ?? '');
  const [guestPhone, setGuestPhone] = useState<string>('');
  const [specialRequests, setSpecialRequests] = useState<string>('');

  // Payment simulation
  const [paymentOption, setPaymentOption] = useState<'full' | 'deposit'>('deposit');
  const [cardNumber, setCardNumber] = useState<string>('4242 4242 4242 4242');
  const [cardExpiry, setCardExpiry] = useState<string>('12/30');
  const [cardCvc, setCardCvc] = useState<string>('123');

  // Completed booking reference
  const [confirmedReservation, setConfirmedReservation] = useState<Reservation | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Available room units for selected room type
  const availableUnits = getAvailableRoomUnits(
    property.id,
    selectedRoomType.id,
    checkInDate,
    checkOutDate,
    state.roomUnits,
    state.reservations
  );

  const nights = calculateNights(checkInDate, checkOutDate);
  
  // Calculate optional services cost
  const servicesCostAUD = selectedServices.reduce((sum, s) => {
    let cost = s.costAUD;
    if (s.perPerson) cost *= (adults + children);
    if (s.perNight) cost *= (nights > 0 ? nights : 1);
    return sum + cost;
  }, 0);

  // Calculate complete pricing
  const pricing = priceStayForRoomType(
    selectedRoomType.basePriceAUD,
    selectedRoomType.id,
    property.id,
    checkInDate,
    checkOutDate,
    state.seasonalRates,
    servicesCostAUD
  );

  const toggleService = (srv: OptionalService) => {
    if (selectedServices.some(s => s.id === srv.id)) {
      setSelectedServices(selectedServices.filter(s => s.id !== srv.id));
    } else {
      setSelectedServices([...selectedServices, srv]);
    }
  };

  // B12: a ref (not state) so a fast double click cannot slip past a stale render.
  const submittingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  // Demo checkout: the booking is created once, then the fake card can be retried against it.
  const simulationOn = !store.isRemote;
  const [createdRes, setCreatedRes] = useState<Reservation | null>(null);
  const [payNote, setPayNote] = useState('');
  // B12: one key per wizard, so a repeated request cannot make a second booking.
  const idempotencyKeyRef = useRef<string>(
    typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `k-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
  // DEC-02: the one-time link a guest without an account uses to manage the booking.
  const [manageToken, setManageToken] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const manageLink = manageToken ? `${window.location.origin}/customer/manage/${manageToken}` : '';

  const handleCompleteBooking = async () => {
    if (submittingRef.current) return;
    if (!guestName || !guestEmail || !guestPhone) {
      setErrorMessage(t('wizard.requiredContactError'));
      return;
    }

    // DEC-03: with a database the room type is sold and the server counts what is left;
    // the room itself is chosen by staff before check-in. Demo mode still picks a unit.
    if (!createdRes && !store.isRemote && availableUnits.length === 0) {
      setErrorMessage(t('wizard.noUnitsError'));
      return;
    }

    const dueToday = paymentOption === 'full' ? pricing.grossTotalAUD : pricing.depositRequiredAUD;
    submittingRef.current = true;
    setSubmitting(true);
    setErrorMessage('');
    setPayNote('');
    try {
      let booking = createdRes;
      if (!booking) {
        const result = await createReservation({
          propertyId: property.id,
          roomTypeId: selectedRoomType.id,
          roomUnitId: store.isRemote ? '' : availableUnits[0].id,
          guestName,
          guestEmail,
          guestPhone,
          guestCount: { adults, children },
          checkInDate,
          checkOutDate,
          baseRatePerNightAUD: selectedRoomType.basePriceAUD,
          totalPriceAUD: pricing.grossTotalAUD,
          // Nothing is recorded as paid here: with a database no money is collected
          // (B20), and in demo mode the simulated charge below records it.
          depositPaidAUD: 0,
          paymentStatus: 'pending',
          bookingStatus: 'confirmed',
          bookingSource: 'Direct Website',
          optionalServices: selectedServices,
          specialRequests
        }, { extrasAUD: servicesCostAUD, extraCodes: selectedServices.map(s => s.id), idempotencyKey: idempotencyKeyRef.current });
        if (!(result.success && result.reservation)) {
          setErrorMessage(result.error || t('wizard.bookingFailed'));
          return;
        }
        booking = result.reservation;
        if (result.manageToken) setManageToken(result.manageToken);
        setCreatedRes(booking);
        if (onBookingCompleted) onBookingCompleted(booking);
      }

      if (simulationOn) {
        // A short pause so the guest sees the payment being processed.
        setPayNote(t('wizard.simProcessing'));
        await new Promise(r => setTimeout(r, 900));
        const paid = await simulatePayment(booking.id, dueToday, { number: cardNumber, expiry: cardExpiry, cvc: cardCvc });
        setPayNote('');
        if (paid.reservation) booking = paid.reservation;
        if (!paid.success) {
          // The booking stays held and unpaid; the guest can fix the card and try again.
          setErrorMessage(t(paid.reason === 'declined' ? 'wizard.simDeclined' : 'wizard.simInvalidCard'));
          return;
        }
      }
      setConfirmedReservation(booking);
      setStep(7);
    } catch (err) {
      setErrorMessage(err instanceof Error && err.message ? err.message : t('wizard.bookingFailed'));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
      setPayNote('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 animate-in fade-in duration-200">
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-2xl w-full overflow-hidden flex flex-col justify-between">
        
        {/* Header */}
        <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 block">
              Sample Hotel &amp; Resorts • {property.name}
            </span>
            <h2 className="text-xl font-bold font-display text-slate-900 dark:text-white">
              {t('wizard.title')}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step Progress Bar */}
        <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 flex">
          {[1,2,3,4,5,6,7].map(s => (
            <div
              key={s}
              className={`h-full flex-1 transition-all ${
                s <= step ? 'bg-emerald-600' : 'bg-transparent'
              }`}
            />
          ))}
        </div>

        {/* Step Content */}
        <div className="p-6 sm:p-8 space-y-6 max-h-[75vh] overflow-y-auto custom-scrollbar">
          
          {errorMessage && (
            <div className="p-4 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 rounded-2xl border border-red-200 dark:border-red-800 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* STEP 3: Optional Add-ons */}
          {step === 3 && (
            <div className="space-y-6">
              <div className="bg-emerald-50 dark:bg-emerald-950/40 p-4 rounded-2xl border border-emerald-200 dark:border-emerald-800 flex items-center justify-between text-xs">
                <div>
                  <span className="font-semibold text-emerald-900 dark:text-emerald-200 block">
                    {t('wizard.selectedSuite', { room: getLocalizedRoomName(selectedRoomType.id, selectedRoomType.name, t, selectedRoomType.code) })}
                  </span>
                  <span className="text-emerald-700 dark:text-emerald-400">
                    {formatDateAU(checkInDate)} – {formatDateAU(checkOutDate)} ({t('wizard.nightCount', { count: nights })})
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-base font-bold font-display text-emerald-900 dark:text-emerald-100 tabular-nums">
                    {formatAUD(pricing.subtotalNightsAUD + pricing.weekendSurchargeAUD)}
                  </span>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-500">{t('wizard.selectEnhancements')}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {serviceList.map(srv => {
                    const isSelected = selectedServices.some(s => s.id === srv.id);
                    return (
                      <div
                        key={srv.id}
                        onClick={() => toggleService(srv)}
                        className={`p-4 rounded-2xl border cursor-pointer transition-all flex flex-col justify-between space-y-3 ${
                          isSelected
                            ? 'bg-emerald-50/50 dark:bg-emerald-950/30 border-emerald-600 dark:border-emerald-500 shadow-xs'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="font-bold text-slate-900 dark:text-white text-sm block">{getLocalizedOptionalServiceName(srv.id, srv.name, t)}</span>
                            <span className="text-xs text-slate-500 dark:text-slate-400 mt-1 block">{getLocalizedOptionalServiceDescription(srv.id, srv.description, t)}</span>
                          </div>
                          <div className={`w-5 h-5 rounded-full flex items-center justify-center border transition-colors shrink-0 ${
                            isSelected ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300 dark:border-slate-700'
                          }`}>
                            {isSelected && <Check className="w-3 h-3" />}
                          </div>
                        </div>
                        <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                          +{formatAUD(srv.costAUD)} {srv.perPerson ? t('wizard.perPerson') : ''} {srv.perNight ? t('wizard.perNight') : ''}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: Guest Contact Details */}
          {step === 4 && (
            <div className="space-y-6">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-500">{t('wizard.contactDetails')}</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">{t('wizard.fullName')} *</label>
                  <input
                    type="text"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-sm px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">{t('wizard.email')} *</label>
                  <input
                    type="email"
                    value={guestEmail}
                    onChange={(e) => setGuestEmail(e.target.value)}
                    className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-sm px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">{t('wizard.phone')} *</label>
                  <input
                    type="tel"
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-sm px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">{t('hero.guests')}</label>
                  <div className="text-xs font-medium bg-slate-100 dark:bg-slate-800 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200">
                    {t('wizard.guestCount', { adults, children })}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">{t('wizard.specialRequests')}</label>
                <textarea
                  value={specialRequests}
                  onChange={(e) => setSpecialRequests(e.target.value)}
                  rows={3}
                  className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-sm px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>
          )}

          {/* STEP 5: Price Review & Tax Breakdown */}
          {step === 5 && (
            <div className="space-y-6">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-500">{t('wizard.priceSummary')}</h3>

              <div className="bg-slate-50 dark:bg-slate-900/80 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4 text-xs">
                
                <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                  <span>{t('wizard.roomNightsRate', { room: getLocalizedRoomName(selectedRoomType.id, selectedRoomType.name, t, selectedRoomType.code), nights, rate: formatAUD(selectedRoomType.basePriceAUD) })}</span>
                  <span className="font-semibold tabular-nums">{formatAUD(pricing.subtotalNightsAUD)}</span>
                </div>

                {pricing.weekendSurchargeAUD > 0 && (
                  <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                    <span>{t('wizard.weekendSurcharge')}</span>
                    <span className="font-semibold tabular-nums">+{formatAUD(pricing.weekendSurchargeAUD)}</span>
                  </div>
                )}

                {selectedServices.length > 0 && (
                  <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                    <span>{t('wizard.enhancementsCost')} ({selectedServices.map(s => getLocalizedOptionalServiceName(s.id, s.name, t)).join(', ')})</span>
                    <span className="font-semibold tabular-nums">+{formatAUD(pricing.optionalServicesAUD)}</span>
                  </div>
                )}

                <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <span>{t('wizard.gstTax')}</span>
                  <span className="font-medium tabular-nums">{formatAUD(pricing.gstAmountAUD)}</span>
                </div>

                <div className="flex justify-between py-2 text-base font-bold text-slate-900 dark:text-white pt-2 border-t-2 border-slate-900 dark:border-slate-100">
                  <span>{t('wizard.totalPrice')}</span>
                  <span className="text-emerald-700 dark:text-emerald-400 tabular-nums">{formatAUD(pricing.grossTotalAUD)}</span>
                </div>
              </div>

              {/* Cancellation Policy Box */}
              <div className="bg-amber-50 dark:bg-amber-950/30 p-4 rounded-2xl border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-amber-600" />
                  {t('wizard.cancellationTitle')}
                </div>
                <p>
                  {t('wizard.cancellationBody', { date: formatDateAU(checkInDate) })}
                </p>
              </div>
            </div>
          )}

          {/* STEP 6: Payment Simulation */}
          {step === 6 && (
            <div className="space-y-6">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-500">{t('wizard.stepPayment')}</h3>

              {/* Live bookings: payments are manual (DEC-04). Nothing is charged here. */}
              {!simulationOn && (
                <div className="p-5 rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 space-y-2" data-testid="manual-pay-panel">
                  <span className="font-bold text-sm block text-slate-900 dark:text-white">{t('wizard.manualPayTitle')}</span>
                  <span className="text-lg font-bold text-emerald-700 dark:text-emerald-400 tabular-nums block">
                    {t('wizard.dueToday', { amount: formatAUD(pricing.depositRequiredAUD) })}
                  </span>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {t('wizard.manualPayBody', { amount: formatAUD(pricing.depositRequiredAUD) })}
                  </p>
                </div>
              )}

              {simulationOn && (<>
              {/* Deposit vs Full Pay Segmented Control */}
              <div className="grid grid-cols-2 gap-4">
                <div
                  onClick={() => setPaymentOption('deposit')}
                  className={`p-4 rounded-2xl border cursor-pointer transition-all ${
                    paymentOption === 'deposit'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-600'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <span className="font-bold text-sm block text-slate-900 dark:text-white">{t('wizard.payDeposit')}</span>
                  <span className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold tabular-nums mt-1 block">
                    {t('wizard.dueToday', { amount: formatAUD(pricing.depositRequiredAUD) })}
                  </span>
                </div>

                <div
                  onClick={() => setPaymentOption('full')}
                  className={`p-4 rounded-2xl border cursor-pointer transition-all ${
                    paymentOption === 'full'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-600'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <span className="font-bold text-sm block text-slate-900 dark:text-white">{t('wizard.payFull')}</span>
                  <span className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold tabular-nums mt-1 block">
                    {t('wizard.dueToday', { amount: formatAUD(pricing.grossTotalAUD) })}
                  </span>
                </div>
              </div>

              {/* Simulated Card Fields */}
              <div className="bg-slate-100 dark:bg-slate-800/60 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4 text-xs">
                <div className="flex items-center justify-between text-slate-500">
                  <span className="font-semibold uppercase tracking-wider flex items-center gap-1.5">
                    <CreditCard className="w-4 h-4 text-emerald-600" />
                    {t('wizard.simulatedPayment')}
                  </span>
                  <span className="text-[10px] bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 px-2 py-0.5 rounded font-semibold">
                    {t('wizard.encryptedTestMode')}
                  </span>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="text-[11px] text-slate-500 block mb-1">{t('wizard.cardNumber')}</label>
                    <input
                      type="text"
                      value={cardNumber}
                      onChange={(e) => setCardNumber(e.target.value)}
                      className="w-full bg-white dark:bg-slate-900 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-mono text-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] text-slate-500 block mb-1">{t('wizard.expiry')}</label>
                      <input
                        type="text"
                        value={cardExpiry}
                        onChange={(e) => setCardExpiry(e.target.value)}
                        className="w-full bg-white dark:bg-slate-900 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-mono text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-500 block mb-1">{t('wizard.cvc')}</label>
                      <input
                        type="text"
                        value={cardCvc}
                        onChange={(e) => setCardCvc(e.target.value)}
                        className="w-full bg-white dark:bg-slate-900 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-mono text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                  {simulationOn && (
                    <p className="text-[10px] text-slate-500" data-testid="sim-hint">{t('wizard.simTestCards')}</p>
                  )}
                </div>
              </div>
              </>)}
            </div>
          )}

          {/* STEP 7: Confirmation & Reference Number */}
          {step === 7 && confirmedReservation && (
            <div className="text-center space-y-6 py-4">
              <div className="w-16 h-16 bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 rounded-full flex items-center justify-center mx-auto shadow-md">
                <CheckCircle2 className="w-10 h-10" />
              </div>

              <div>
                <h3 className="text-2xl font-bold font-display text-slate-900 dark:text-white">
                  {t('wizard.bookingSuccess')}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {t('wizard.keepReference')}
                </p>
              </div>

              {/* Reference Card */}
              <div className="bg-slate-50 dark:bg-slate-900/80 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md mx-auto text-left space-y-3 text-xs">
                <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3">
                  <span className="text-slate-500 font-medium">{t('wizard.refNumber')}</span>
                  <span className="font-mono text-base font-bold text-emerald-700 dark:text-emerald-400">
                    {confirmedReservation.referenceNumber}
                  </span>
                </div>

                <div className="flex justify-between">
                  <span className="text-slate-500">{t('wizard.propertyLabel')}</span>
                  <span className="font-semibold text-slate-900 dark:text-white">{property.name}</span>
                </div>

                <div className="flex justify-between">
                  <span className="text-slate-500">{t('wizard.roomLabel')}</span>
                  <span className="font-semibold text-slate-900 dark:text-white">{getLocalizedRoomName(selectedRoomType.id, selectedRoomType.name, t, selectedRoomType.code)}</span>
                </div>

                <div className="flex justify-between">
                  <span className="text-slate-500">{t('wizard.datesLabel')}</span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {formatDateAU(confirmedReservation.checkInDate)} – {formatDateAU(confirmedReservation.checkOutDate)} ({t('wizard.nightCount', { count: confirmedReservation.totalNights })})
                  </span>
                </div>

                <div className="flex justify-between">
                  <span className="text-slate-500">{t('wizard.paymentStatusLabel')}</span>
                  <span className={`font-bold capitalize ${confirmedReservation.paymentStatus === 'pending' ? 'text-amber-600' : 'text-emerald-700 dark:text-emerald-400'}`}>{getLocalizedStatus(confirmedReservation.paymentStatus, t)}</span>
                </div>

                <div className="flex justify-between border-t border-slate-200 dark:border-slate-800 pt-3 text-sm font-bold">
                  <span>{t('wizard.totalPaid')}</span>
                  <span className="tabular-nums text-emerald-700 dark:text-emerald-400">{formatAUD(confirmedReservation.depositPaidAUD)}</span>
                </div>
              </div>

              {manageLink && (
                <div className="max-w-md mx-auto text-left rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/30 p-3 space-y-2" data-testid="manage-link-box">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">{t('wizard.manageLinkTitle')}</p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">{t('wizard.manageLinkHelp')}</p>
                  <div className="flex gap-2">
                    <input readOnly value={manageLink} onFocus={e => e.currentTarget.select()} aria-label={t('wizard.manageLinkTitle')}
                      className="flex-1 min-w-0 text-[11px] font-mono px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900" />
                    <button type="button"
                      onClick={() => { void navigator.clipboard?.writeText(manageLink).then(() => setLinkCopied(true)); }}
                      className="px-3 py-1.5 text-[11px] font-semibold rounded-lg bg-emerald-700 text-white cursor-pointer">
                      {linkCopied ? t('wizard.linkCopied') : t('wizard.copyLink')}
                    </button>
                  </div>
                </div>
              )}

              {simulationOn ? (
                <p className="text-[11px] max-w-md mx-auto rounded-lg bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 p-2.5" role="note" data-testid="sim-banner">
                  {t('wizard.simBanner')}
                </p>
              ) : (
                <p className="text-[11px] text-slate-500 max-w-md mx-auto" role="note">
                  {t('wizard.manualPayNotice', { amount: formatAUD(pricing.depositRequiredAUD) })}
                </p>
              )}

              <div className="flex items-center justify-center gap-4 pt-2">
                <button
                  onClick={() => window.print()}
                  className="flex items-center gap-2 px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-800 dark:text-slate-200 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>{t('wizard.printConfirmation')}</span>
                </button>
              </div>
            </div>
          )}

        </div>

        {/* Wizard Footer Controls */}
        <div className="p-6 bg-slate-50 dark:bg-slate-900/80 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
          {step > 3 && step < 7 ? (
            <button
              onClick={() => setStep(step - 1)}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{t('wizard.back')}</span>
            </button>
          ) : <div />}

          {step < 6 && (
            <button
              onClick={() => {
                setErrorMessage(null);
                setStep(step + 1);
              }}
              className="flex items-center gap-2 px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-medium text-xs rounded-xl shadow-md transition-colors cursor-pointer"
            >
              <span>{t('wizard.continue')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}

          {step === 6 && (
            <button
              onClick={handleCompleteBooking}
              disabled={submitting}
              className="disabled:opacity-60 disabled:cursor-not-allowed flex items-center gap-2 px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-medium text-xs rounded-xl shadow-md transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {payNote
                  ? payNote
                  : simulationOn
                    ? t(createdRes ? 'wizard.simRetry' : 'wizard.simPay', { amount: formatAUD(paymentOption === 'full' ? pricing.grossTotalAUD : pricing.depositRequiredAUD) })
                    : t('wizard.completeBooking')}
              </span>
            </button>
          )}

          {step === 7 && (
            <button
              onClick={onClose}
              className="px-6 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs rounded-xl shadow-md transition-colors cursor-pointer"
            >
              {t('wizard.close')}
            </button>
          )}
        </div>

      </div>
    </div>
  );
};
