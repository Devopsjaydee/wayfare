import React, { useEffect, useState } from 'react';
import { ArrowLeft, CreditCard, Lock, Luggage, ShieldCheck, Wallet } from 'lucide-react';
import type {
  BookingRecord,
  FareTierId,
  FlightOffer,
  PassengerInput,
  TaxBreakdown,
  UserProfile,
} from '../../shared/types.ts';
import { formatCardNumberDisplay, formatCurrencyExact, formatTime12h } from '../utils/format.ts';

interface CheckoutViewProps {
  outboundFlight: FlightOffer;
  returnFlight?: FlightOffer;
  fareId: FareTierId;
  passengersCount: number;
  selectedSeatsOutbound: string[];
  selectedSeatsReturn: string[];
  authToken: string | null;
  currentUser: UserProfile | null;
  initialCouponCode?: string;
  onRequireAuth: (mode: 'login' | 'signup') => void;
  onUserUpdated: (user: UserProfile) => void;
  onOpenTerms: () => void;
  onBack: () => void;
  onEditSeats: () => void;
  onBookingCompleted: (booking: BookingRecord) => void;
}

export const CheckoutView: React.FC<CheckoutViewProps> = ({
  outboundFlight,
  returnFlight,
  fareId,
  passengersCount,
  selectedSeatsOutbound,
  selectedSeatsReturn,
  authToken,
  currentUser,
  initialCouponCode = '',
  onRequireAuth,
  onUserUpdated,
  onOpenTerms,
  onBack,
  onEditSeats,
  onBookingCompleted,
}) => {
  const [passengers, setPassengers] = useState<PassengerInput[]>(() => {
    const nameParts = (currentUser?.fullName || '').trim().split(/\s+/);
    const first = nameParts[0] || '';
    const last = nameParts.slice(1).join(' ') || '';

    return Array.from({ length: passengersCount }, (_, i) => ({
      firstName: i === 0 ? first : '',
      lastName: i === 0 ? last : '',
      dateOfBirth: '1992-05-14',
      email: i === 0 ? currentUser?.email || '' : '',
      phone: i === 0 ? currentUser?.phone || '' : '',
      knownTravelerNumber: '',
    }));
  });

  const [extraBagsPerPassenger, setExtraBagsPerPassenger] = useState<number[]>(() =>
    Array.from({ length: passengersCount }, () => 0)
  );
  const totalExtraBagsCount = extraBagsPerPassenger.reduce((sum, n) => sum + n, 0);
  const [couponInput, setCouponInput] = useState(initialCouponCode);
  const [appliedCoupon, setAppliedCoupon] = useState(initialCouponCode);
  const [couponFeedback, setCouponFeedback] = useState<string | null>(null);
  const [useWalletBalance, setUseWalletBalance] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(true);
  const [breakdown, setBreakdown] = useState<TaxBreakdown | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  const [cardNumber, setCardNumber] = useState('');
  const [expMonth, setExpMonth] = useState('08');
  const [expYear, setExpYear] = useState('29');
  const [cvc, setCvc] = useState('');
  const [billingZip, setBillingZip] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  // Autofill primary passenger if user signs in during checkout
  useEffect(() => {
    if (!currentUser) return;
    setPassengers((prev) =>
      prev.map((p, idx) => {
        if (idx !== 0) return p;
        const parts = currentUser.fullName.trim().split(/\s+/);
        return {
          ...p,
          firstName: p.firstName || parts[0] || '',
          lastName: p.lastName || parts.slice(1).join(' ') || '',
          email: p.email || currentUser.email,
          phone: p.phone || currentUser.phone || '',
        };
      })
    );
  }, [currentUser]);

  useEffect(() => {
    if (initialCouponCode) {
      setCouponInput(initialCouponCode);
      setAppliedCoupon(initialCouponCode);
    }
  }, [initialCouponCode]);

  useEffect(() => {
    let active = true;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    const primaryEmail = passengers[0]?.email || currentUser?.email || '';

    fetch('/api/gateway/quote', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        outboundFlightId: outboundFlight.id,
        returnFlightId: returnFlight?.id,
        fareId,
        passengerCount: passengersCount,
        selectedSeatsOutbound,
        selectedSeatsReturn,
        checkedBagsCount: totalExtraBagsCount,
        extraBagsPerPassenger,
        couponCode: appliedCoupon,
        primaryEmail,
        useWalletBalance: Boolean(currentUser && useWalletBalance),
      }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to compute tax quote.');
        if (active) {
          setBreakdown(data.breakdown);
          setQuoteError(null);
          setCouponFeedback(null);
        }
      })
      .catch((err) => {
        if (!active) return;
        const msg = err instanceof Error ? err.message : 'Quote failed.';
        if (appliedCoupon) {
          setCouponFeedback(msg);
          setAppliedCoupon('');
        } else {
          setQuoteError(msg);
        }
      });

    return () => {
      active = false;
    };
  }, [
    outboundFlight.id,
    returnFlight?.id,
    fareId,
    passengersCount,
    selectedSeatsOutbound,
    selectedSeatsReturn,
    totalExtraBagsCount,
    extraBagsPerPassenger,
    appliedCoupon,
    passengers[0]?.email,
    useWalletBalance,
    authToken,
    currentUser,
  ]);

  const updatePassenger = (idx: number, field: keyof PassengerInput, value: string) => {
    setPassengers((prev) => prev.map((p, i) => (i === idx ? { ...p, [field]: value } : p)));
  };

  const fillTestVisa = () => {
    setCardNumber('4111 1111 1111 1111');
    setExpMonth('12');
    setExpYear('29');
    setCvc('411');
    setBillingZip('10001');
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acceptedTerms) {
      setPaymentError('Please accept the Terms & Conditions before ticketing.');
      return;
    }

    setPaymentError(null);
    setSubmitting(true);

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;

      const intentRes = await fetch('/api/gateway/payment-intents', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          outboundFlightId: outboundFlight.id,
          returnFlightId: returnFlight?.id,
          fareId,
          passengers,
          selectedSeatsOutbound,
          selectedSeatsReturn,
          checkedBagsCount: totalExtraBagsCount,
          extraBagsPerPassenger,
          couponCode: appliedCoupon,
          useWalletBalance: Boolean(currentUser && useWalletBalance),
        }),
      });
      const intentJson = await intentRes.json();
      if (!intentRes.ok) {
        throw new Error(intentJson.error || 'Could not initialize payment intent.');
      }

      const confirmRes = await fetch(
        `/api/gateway/payment-intents/${encodeURIComponent(intentJson.paymentIntent.id)}/confirm`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cardNumber,
            expMonth,
            expYear,
            cvc,
            billingZip,
            selectedSeatsOutbound,
            selectedSeatsReturn,
          }),
        }
      );
      const confirmJson = await confirmRes.json();
      if (!confirmRes.ok) {
        throw new Error(confirmJson.error || 'Card authorization was declined.');
      }

      if (confirmJson.updatedUser) {
        onUserUpdated(confirmJson.updatedUser);
      }

      onBookingCompleted(confirmJson.booking);
    } catch (err) {
      setPaymentError(err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const fareName = outboundFlight.fares.find((f) => f.id === fareId)?.name || 'Main Cabin';
  const amountDueOnCard = breakdown?.amountDueOnCard ?? breakdown?.grandTotal ?? 0;

  return (
    <section className="max-w-7xl mx-auto px-6 py-8">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-950 mb-6"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to flight results</span>
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <form onSubmit={handleCheckoutSubmit} className="lg:col-span-8 space-y-6">
          {/* 2% Wallet Reward Callout */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Wallet className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-bold text-slate-950">
                  {currentUser
                    ? `Earn +${formatCurrencyExact(breakdown?.rewardCashbackEstimate || 0)} (2% reward) in your Wayfare Wallet`
                    : 'Sign in or Sign up to earn 2% ticket cashback into your Wayfare Wallet'}
                </div>
                <div className="text-xs text-slate-600 mt-0.5">
                  {currentUser
                    ? `Available wallet balance: ${formatCurrencyExact(currentUser.walletBalance)}`
                    : 'Every ticket booking credits 2% of the total booking value directly to your account wallet.'}
                </div>
              </div>
            </div>

            {currentUser ? (
              currentUser.walletBalance > 0 && (
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={useWalletBalance}
                    onChange={(e) => setUseWalletBalance(e.target.checked)}
                    className="accent-blue-700"
                  />
                  <span>Apply Wallet ({formatCurrencyExact(currentUser.walletBalance)})</span>
                </label>
              )
            ) : (
              <button
                type="button"
                onClick={() => onRequireAuth('signup')}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg shrink-0"
              >
                Sign Up / Sign In
              </button>
            )}
          </div>

          {/* Passenger Forms */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
            <div>
              <h2 className="text-xl font-bold text-slate-950 font-display">Traveler Information</h2>
              <p className="text-xs text-slate-500 mt-1">
                Enter legal names matching government-issued ID for TSA Secure Flight verification.
              </p>
            </div>

            {passengers.map((pax, idx) => (
              <div key={idx} className="pt-4 border-t border-slate-100 space-y-4">
                <div className="text-sm font-semibold text-slate-900">
                  Traveler {idx + 1} {idx === 0 ? '(Primary Contact)' : ''}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">First Name</label>
                    <input
                      type="text"
                      required
                      value={pax.firstName}
                      onChange={(e) => updatePassenger(idx, 'firstName', e.target.value)}
                      placeholder="e.g. Jordan"
                      className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Last Name</label>
                    <input
                      type="text"
                      required
                      value={pax.lastName}
                      onChange={(e) => updatePassenger(idx, 'lastName', e.target.value)}
                      placeholder="e.g. Miller"
                      className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Date of Birth</label>
                    <input
                      type="date"
                      required
                      value={pax.dateOfBirth}
                      onChange={(e) => updatePassenger(idx, 'dateOfBirth', e.target.value)}
                      className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      TSA PreCheck / KTN (Optional)
                    </label>
                    <input
                      type="text"
                      value={pax.knownTravelerNumber || ''}
                      onChange={(e) => updatePassenger(idx, 'knownTravelerNumber', e.target.value)}
                      placeholder="9-digit Known Traveler #"
                      className="w-full h-10 px-3 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Email Address</label>
                    <input
                      type="email"
                      required
                      value={pax.email}
                      onChange={(e) => updatePassenger(idx, 'email', e.target.value)}
                      placeholder="jordan@example.com"
                      className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">US Mobile Phone</label>
                    <input
                      type="tel"
                      required
                      value={pax.phone}
                      onChange={(e) => updatePassenger(idx, 'phone', e.target.value)}
                      placeholder="(415) 555-0148"
                      className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
                    />
                  </div>
                </div>
              </div>
            ))}

            {/* Dedicated Extra Checked Baggage Section with Per-Bag Fee Schedule */}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Luggage className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-xl font-bold text-slate-950 font-display">
                    Checked Baggage &amp; Extra Bags
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {fareId === 'first'
                      ? 'Domestic First includes 2 checked bags per traveler. Add extra bags below if needed.'
                      : 'Carry-on and personal item are included. Add checked bags below at standard US domestic rates.'}
                  </p>
                </div>
              </div>

              <div className="text-xs font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 shrink-0">
                {fareId === 'first'
                  ? 'Extra Bag (3rd+): $45/leg'
                  : '1st Bag: $35/leg · Extra (2nd+): $45/leg'}
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {passengers.map((pax, idx) => {
                const count = extraBagsPerPassenger[idx] || 0;
                const directions = returnFlight ? 2 : 1;
                const includedPerPax = fareId === 'first' ? 2 : 0;
                const bagFeesList: number[] = [];
                for (let b = 0; b < count; b++) {
                  const perLeg = includedPerPax === 0 && b === 0 ? 35 : 45;
                  bagFeesList.push(perLeg * directions);
                }
                const travelerBagTotal = bagFeesList.reduce((s, v) => s + v, 0);
                const travelerName =
                  pax.firstName || pax.lastName
                    ? `${pax.firstName} ${pax.lastName}`.trim()
                    : `Traveler ${idx + 1}`;

                return (
                  <div
                    key={idx}
                    className="py-4 first:pt-2 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{travelerName}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {includedPerPax > 0 ? `${includedPerPax} included free · ` : ''}
                        {count === 0
                          ? 'No extra checked bags added'
                          : bagFeesList
                              .map(
                                (fee, bIdx) =>
                                  `Bag ${includedPerPax + bIdx + 1}: ${formatCurrencyExact(fee / directions)}/leg`
                              )
                              .join(' · ')}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4">
                      <div className="font-mono text-sm font-semibold text-slate-950 tabular-nums">
                        {formatCurrencyExact(travelerBagTotal)}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`Remove checked bag for ${travelerName}`}
                          onClick={() =>
                            setExtraBagsPerPassenger((prev) =>
                              prev.map((val, i) => (i === idx ? Math.max(0, val - 1) : val))
                            )
                          }
                          disabled={count === 0}
                          className="w-9 h-9 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-40"
                        >
                          -
                        </button>
                        <span className="font-mono text-sm font-semibold w-8 text-center tabular-nums">
                          {count}
                        </span>
                        <button
                          type="button"
                          aria-label={`Add extra checked bag for ${travelerName}`}
                          onClick={() =>
                            setExtraBagsPerPassenger((prev) =>
                              prev.map((val, i) => (i === idx ? Math.min(3, val + 1) : val))
                            )
                          }
                          disabled={count >= 3}
                          className="w-9 h-9 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-40"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>Standard allowance: max 50 lbs (23 kg) and 62 linear inches per checked bag</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {totalExtraBagsCount} extra {totalExtraBagsCount === 1 ? 'bag' : 'bags'} ·{' '}
                {returnFlight ? '2 directions' : '1 direction'}
              </span>
            </div>
          </div>

          {/* Payment Gateway Card Processor */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <CreditCard className="w-5 h-5 text-blue-700" />
                <div>
                  <h2 className="text-xl font-bold text-slate-950 font-display">Wayfare Pay Gateway</h2>
                  <p className="text-xs text-slate-500">
                    {amountDueOnCard === 0
                      ? 'Covered 100% by your Wayfare Wallet balance'
                      : 'Server-verified PaymentIntent capture with Luhn & HMAC-SHA256 webhook receipt'}
                  </p>
                </div>
              </div>

              {amountDueOnCard > 0 && (
                <button
                  type="button"
                  onClick={fillTestVisa}
                  className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
                >
                  Fill Test Visa
                </button>
              )}
            </div>

            {amountDueOnCard > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-12">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Card Number</label>
                  <input
                    type="text"
                    required
                    inputMode="numeric"
                    value={cardNumber}
                    onChange={(e) => setCardNumber(formatCardNumberDisplay(e.target.value))}
                    placeholder="4111 1111 1111 1111"
                    className="w-full h-11 px-3.5 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Exp Month</label>
                  <input
                    type="text"
                    required
                    maxLength={2}
                    value={expMonth}
                    onChange={(e) => setExpMonth(e.target.value.replace(/\D/g, '').slice(0, 2))}
                    placeholder="MM"
                    className="w-full h-11 px-3 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Exp Year</label>
                  <input
                    type="text"
                    required
                    maxLength={2}
                    value={expYear}
                    onChange={(e) => setExpYear(e.target.value.replace(/\D/g, '').slice(0, 2))}
                    placeholder="YY"
                    className="w-full h-11 px-3 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-600 mb-1">CVC</label>
                  <input
                    type="text"
                    required
                    maxLength={4}
                    value={cvc}
                    onChange={(e) => setCvc(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="411"
                    className="w-full h-11 px-3 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Billing ZIP</label>
                  <input
                    type="text"
                    required
                    maxLength={10}
                    value={billingZip}
                    onChange={(e) => setBillingZip(e.target.value)}
                    placeholder="10001"
                    className="w-full h-11 px-3 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
                  />
                </div>
              </div>
            )}

            <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="mt-0.5 accent-blue-700"
              />
              <span>
                I agree to the{' '}
                <button
                  type="button"
                  onClick={onOpenTerms}
                  className="font-semibold text-blue-700 underline"
                >
                  Wayfare Terms &amp; Conditions
                </button>
                , US DOT 24-hour cancellation rules, and 2% Wallet Reward terms.
              </span>
            </label>

            {paymentError && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800"
              >
                {paymentError}
              </div>
            )}

            <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>256-bit TLS encrypted · Price locked during gateway authorization</span>
              </div>

              <button
                type="submit"
                disabled={submitting || !breakdown}
                className="px-6 py-3 bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white text-sm font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <Lock className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Authorizing Payment...'
                    : amountDueOnCard === 0
                      ? 'Confirm with Wallet & Issue Ticket'
                      : `Pay ${formatCurrencyExact(amountDueOnCard)} & Issue Ticket`}
                </span>
              </button>
            </div>
          </div>
        </form>

        {/* Sticky Itinerary & US Tax Summary */}
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-5 lg:sticky lg:top-24">
          <div>
            <div className="text-xs font-medium text-slate-500">
              {returnFlight ? 'Round-trip' : 'One-way'} · {fareName} · {passengersCount}{' '}
              {passengersCount === 1 ? 'Traveler' : 'Travelers'}
            </div>
            <h3 className="text-lg font-bold text-slate-950 font-display mt-1">Trip Summary</h3>
          </div>

          <div className="pt-4 border-t border-slate-100 space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Outbound · {outboundFlight.date}</span>
              <span className="font-mono">{outboundFlight.segments[0].flightNumber}</span>
            </div>
            <div className="flex items-center justify-between text-sm font-semibold text-slate-950">
              <span>
                {outboundFlight.origin.code} to {outboundFlight.destination.code}
              </span>
              <span className="font-mono tabular-nums">
                {formatTime12h(outboundFlight.segments[0].departureTime)}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>
                Seats: {selectedSeatsOutbound.length > 0 ? selectedSeatsOutbound.join(', ') : 'Auto-assigned'}
              </span>
              <button type="button" onClick={onEditSeats} className="text-blue-700 font-medium hover:underline">
                Edit seats
              </button>
            </div>
          </div>

          {returnFlight && (
            <div className="pt-4 border-t border-slate-100 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Return · {returnFlight.date}</span>
                <span className="font-mono">{returnFlight.segments[0].flightNumber}</span>
              </div>
              <div className="flex items-center justify-between text-sm font-semibold text-slate-950">
                <span>
                  {returnFlight.origin.code} to {returnFlight.destination.code}
                </span>
                <span className="font-mono tabular-nums">
                  {formatTime12h(returnFlight.segments[0].departureTime)}
                </span>
              </div>
              <div className="text-xs text-slate-600">
                Seats: {selectedSeatsReturn.length > 0 ? selectedSeatsReturn.join(', ') : 'Auto-assigned'}
              </div>
            </div>
          )}

          {/* Promo Code & Loyalty Discount Input */}
          <div className="pt-4 border-t border-slate-100 space-y-2.5">
            <label className="block text-xs font-semibold text-slate-700">
              Promo Code (First Flight: WAYFARE30)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                placeholder="WAYFARE30"
                className="flex-1 h-9 px-3 text-xs font-mono uppercase bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
              />
              {appliedCoupon ? (
                <button
                  type="button"
                  onClick={() => {
                    setAppliedCoupon('');
                    setCouponInput('');
                    setCouponFeedback(null);
                  }}
                  className="px-3 h-9 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Remove
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setCouponFeedback(null);
                    setAppliedCoupon(couponInput.trim().toUpperCase());
                  }}
                  className="px-3.5 h-9 text-xs font-semibold text-white bg-slate-900 hover:bg-blue-700 rounded-lg transition-colors"
                >
                  Apply
                </button>
              )}
            </div>
            {couponFeedback && (
              <p className="text-[11px] font-medium text-amber-800">{couponFeedback}</p>
            )}
            {breakdown?.isRepeatCustomer && (
              <p className="text-[11px] font-medium text-emerald-700">
                Repeat traveler status verified: 20% worldwide loyalty discount applied.
              </p>
            )}
          </div>

          <div className="pt-4 border-t border-slate-100 space-y-2 text-xs">
            {quoteError ? (
              <div className="text-red-700">{quoteError}</div>
            ) : !breakdown ? (
              <div className="text-slate-500">Calculating federal taxes...</div>
            ) : (
              <>
                <div className="flex justify-between text-slate-700">
                  <span>Base airfare</span>
                  <span className="font-mono tabular-nums">{formatCurrencyExact(breakdown.baseFareTotal)}</span>
                </div>
                {(breakdown.discountAmount || 0) > 0 && (
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>{breakdown.discountLabel || `Discount (${breakdown.discountPercent}% off)`}</span>
                    <span className="font-mono tabular-nums">
                      -{formatCurrencyExact(breakdown.discountAmount || 0)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-slate-700">
                  <span>Seat selection</span>
                  <span className="font-mono tabular-nums">{formatCurrencyExact(breakdown.seatFeesTotal)}</span>
                </div>
                {breakdown.baggageLineItems && breakdown.baggageLineItems.length > 0 ? (
                  breakdown.baggageLineItems.map((item) => (
                    <div key={item.label} className="flex justify-between text-slate-700">
                      <span>
                        {item.label} ×{item.bagCount} (${item.feePerBagPerDirection}/leg × {item.directions})
                      </span>
                      <span className="font-mono tabular-nums">{formatCurrencyExact(item.total)}</span>
                    </div>
                  ))
                ) : (
                  <div className="flex justify-between text-slate-700">
                    <span>Checked baggage</span>
                    <span className="font-mono tabular-nums">{formatCurrencyExact(breakdown.baggageFeesTotal)}</span>
                  </div>
                )}
                <div className="flex justify-between text-slate-500">
                  <span>US Transportation Excise Tax (7.5%)</span>
                  <span className="font-mono tabular-nums">{formatCurrencyExact(breakdown.usExciseTax)}</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>TSA Sept. 11th Security Fee</span>
                  <span className="font-mono tabular-nums">{formatCurrencyExact(breakdown.tsaSecurityFee)}</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>Passenger Facility Charge (PFC)</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrencyExact(breakdown.passengerFacilityCharge)}
                  </span>
                </div>

                {(breakdown.walletApplied || 0) > 0 && (
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>Wayfare Wallet Applied</span>
                    <span className="font-mono tabular-nums">
                      -{formatCurrencyExact(breakdown.walletApplied || 0)}
                    </span>
                  </div>
                )}

                <div className="pt-3 border-t border-slate-200 flex items-baseline justify-between">
                  <span className="text-sm font-bold text-slate-950">Total Due (USD)</span>
                  <span className="font-mono text-xl font-bold text-slate-950 tabular-nums">
                    {formatCurrencyExact(amountDueOnCard)}
                  </span>
                </div>

                {currentUser && (
                  <div className="pt-2 text-xs text-emerald-700 font-medium flex justify-between">
                    <span>2% Wallet Reward Cashback</span>
                    <span className="font-mono tabular-nums">
                      +{formatCurrencyExact(breakdown.rewardCashbackEstimate || 0)}
                    </span>
                  </div>
                )}
              </>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
};
