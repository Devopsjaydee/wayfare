import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import type {
  BookingRecord,
  FareTierId,
  FlightOffer,
  PassengerInput,
  PaymentIntentRecord,
  TaxBreakdown,
  UserProfile,
  WalletTransaction,
  WebhookEventRecord,
} from '../shared/types.ts';
import { toPublicUser } from './auth.ts';
import { mutateDb, readDb } from './db.ts';
import { findFlightOfferById, generateSeatMap } from './flightEngine.ts';

const RUNTIME_WEBHOOK_SECRET =
  process.env.PAYMENT_WEBHOOK_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const rateLimitStore = new Map<string, { count: number; resetAt: number }>();

export function requestTracer(_req: Request, res: Response, next: NextFunction): void {
  const requestId = `req_${crypto.randomBytes(6).toString('hex')}`;
  res.setHeader('X-Request-Id', requestId);
  next();
}

export function apiRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const windowMs = 60_000;
  const maxRequests = 240;

  const entry = rateLimitStore.get(ip);
  if (!entry || entry.resetAt <= now) {
    rateLimitStore.set(ip, { count: 1, resetAt: now + windowMs });
    next();
    return;
  }

  entry.count += 1;
  if (entry.count > maxRequests) {
    res.status(429).json({
      error: 'Too many requests to the Wayfare API gateway. Please wait a moment and retry.',
      code: 'RATE_LIMIT_EXCEEDED',
    });
    return;
  }
  next();
}

export function roundCurrency(val: number): number {
  return Math.round(val * 100) / 100;
}

export function calculateAuthoritativeBreakdown(params: {
  outboundFlight: FlightOffer;
  returnFlight?: FlightOffer;
  fareId: FareTierId;
  passengerCount: number;
  selectedSeatsOutbound: string[];
  selectedSeatsReturn: string[];
  checkedBagsCount: number;
  extraBagsPerPassenger?: number[];
  couponCode?: string;
  isRepeatCustomer?: boolean;
  occupiedOutbound: string[];
  occupiedReturn: string[];
  availableWalletBalance?: number;
  useWalletBalance?: boolean;
}): TaxBreakdown {
  const {
    outboundFlight,
    returnFlight,
    fareId,
    passengerCount,
    selectedSeatsOutbound,
    selectedSeatsReturn,
    checkedBagsCount,
    extraBagsPerPassenger,
    couponCode = '',
    isRepeatCustomer = false,
    occupiedOutbound,
    occupiedReturn,
    availableWalletBalance = 0,
    useWalletBalance = false,
  } = params;

  const outFare = outboundFlight.fares.find((f) => f.id === fareId);
  if (!outFare) {
    throw new Error('Invalid fare tier selected.');
  }

  let baseFareTotal = outFare.pricePerPassenger * passengerCount;
  let totalSegments = outboundFlight.segments.length;
  let directions = 1;

  if (returnFlight) {
    const retFare = returnFlight.fares.find((f) => f.id === fareId);
    if (!retFare) {
      throw new Error('Invalid return fare tier selected.');
    }
    baseFareTotal += retFare.pricePerPassenger * passengerCount;
    totalSegments += returnFlight.segments.length;
    directions = 2;
  }

  let seatFeesTotal = 0;
  if (!outFare.seatSelectionIncluded || fareId === 'main') {
    const outSeatMap = generateSeatMap(outboundFlight.id, occupiedOutbound);
    for (const sNum of selectedSeatsOutbound) {
      const seat = outSeatMap.find((s) => s.seatNumber === sNum);
      if (!seat) throw new Error(`Seat ${sNum} does not exist on outbound flight.`);
      if (seat.occupied) throw new Error(`Seat ${sNum} is already occupied on outbound flight.`);
      if (fareId === 'first' && seat.cabin !== 'first') {
        throw new Error('First Class fare requires selecting a First Class seat.');
      }
      if (fareId !== 'first' && seat.cabin === 'first') {
        seatFeesTotal += seat.price;
      } else if (fareId === 'basic') {
        seatFeesTotal += seat.price;
      } else if (fareId === 'main' && seat.cabin === 'extra_legroom') {
        seatFeesTotal += seat.price;
      }
    }
  }

  if (returnFlight) {
    const retSeatMap = generateSeatMap(returnFlight.id, occupiedReturn);
    for (const sNum of selectedSeatsReturn) {
      const seat = retSeatMap.find((s) => s.seatNumber === sNum);
      if (!seat) throw new Error(`Seat ${sNum} does not exist on return flight.`);
      if (seat.occupied) throw new Error(`Seat ${sNum} is already occupied on return flight.`);
      if (fareId !== 'first' && seat.cabin === 'first') {
        seatFeesTotal += seat.price;
      } else if (fareId === 'basic') {
        seatFeesTotal += seat.price;
      } else if (fareId === 'main' && seat.cabin === 'extra_legroom') {
        seatFeesTotal += seat.price;
      }
    }
  }

  const includedBagsPerPax = outFare.checkedBagsIncluded;
  const perPaxExtraBags: number[] = Array.from({ length: passengerCount }, (_, idx) => {
    if (Array.isArray(extraBagsPerPassenger) && typeof extraBagsPerPassenger[idx] === 'number') {
      return Math.min(3, Math.max(0, Math.round(extraBagsPerPassenger[idx])));
    }
    return 0;
  });

  if (!Array.isArray(extraBagsPerPassenger) || extraBagsPerPassenger.length === 0) {
    let remaining = Math.max(0, Math.min(passengerCount * 3, Math.round(checkedBagsCount)));
    let idx = 0;
    while (remaining > 0) {
      perPaxExtraBags[idx % passengerCount] += 1;
      remaining -= 1;
      idx += 1;
    }
  }

  let firstPaidBags = 0;
  let additionalPaidBags = 0;
  for (const extraCount of perPaxExtraBags) {
    for (let b = 0; b < extraCount; b++) {
      if (includedBagsPerPax === 0 && b === 0) {
        firstPaidBags += 1;
      } else {
        additionalPaidBags += 1;
      }
    }
  }

  const baggageLineItems = [];
  if (firstPaidBags > 0) {
    baggageLineItems.push({
      label: '1st Checked Bag',
      bagCount: firstPaidBags,
      feePerBagPerDirection: 35,
      directions,
      total: roundCurrency(firstPaidBags * 35 * directions),
    });
  }
  if (additionalPaidBags > 0) {
    baggageLineItems.push({
      label: includedBagsPerPax > 0 ? 'Extra Checked Bag (3rd+)' : 'Extra Checked Bag (2nd+)',
      bagCount: additionalPaidBags,
      feePerBagPerDirection: 45,
      directions,
      total: roundCurrency(additionalPaidBags * 45 * directions),
    });
  }

  const baggageFeesTotal = roundCurrency(
    baggageLineItems.reduce((sum, item) => sum + item.total, 0)
  );
  const extraCheckedBagsCount = firstPaidBags + additionalPaidBags;

  // Discount resolution:
  // 1. First-time traveler with coupon WAYFARE30 -> 30% off base fare
  // 2. Repeat traveler (1+ prior bookings) -> automatic 20% off all flights worldwide
  const normalizedCode = couponCode.trim().toUpperCase();
  let discountPercent = 0;
  let discountLabel: string | undefined;
  let appliedCouponCode: string | undefined;

  if (normalizedCode === 'WAYFARE30') {
    if (isRepeatCustomer) {
      throw new Error(
        'Coupon WAYFARE30 is valid only on your first flight booking. As a repeat traveler, your 20% worldwide discount is applied automatically.'
      );
    }
    discountPercent = 30;
    discountLabel = 'First Flight Coupon (WAYFARE30 · 30% Off)';
    appliedCouponCode = 'WAYFARE30';
  } else if (normalizedCode && normalizedCode !== 'WAYFARE20') {
    throw new Error(`Coupon code "${normalizedCode}" is not recognized. Use WAYFARE30 on your first flight.`);
  } else if (isRepeatCustomer) {
    discountPercent = 20;
    discountLabel = 'Repeat Traveler Worldwide Discount (20% Off)';
    appliedCouponCode = normalizedCode === 'WAYFARE20' ? 'WAYFARE20' : 'REPEAT20';
  }

  const discountAmount = roundCurrency(baseFareTotal * (discountPercent / 100));
  const discountedBaseFare = roundCurrency(Math.max(0, baseFareTotal - discountAmount));

  const usExciseTax = roundCurrency(discountedBaseFare * 0.075);
  const tsaSecurityFee = roundCurrency(5.6 * directions * passengerCount);
  const passengerFacilityCharge = roundCurrency(4.5 * totalSegments * passengerCount);

  const grandTotal = roundCurrency(
    discountedBaseFare + seatFeesTotal + baggageFeesTotal + usExciseTax + tsaSecurityFee + passengerFacilityCharge
  );

  const walletApplied = useWalletBalance
    ? roundCurrency(Math.min(Math.max(0, availableWalletBalance), grandTotal))
    : 0;
  const amountDueOnCard = roundCurrency(grandTotal - walletApplied);
  const rewardCashbackEstimate = roundCurrency(grandTotal * 0.02);

  return {
    baseFareTotal: roundCurrency(baseFareTotal),
    discountAmount,
    discountPercent,
    discountLabel,
    appliedCouponCode,
    isRepeatCustomer,
    seatFeesTotal: roundCurrency(seatFeesTotal),
    baggageFeesTotal: roundCurrency(baggageFeesTotal),
    baggageLineItems,
    extraCheckedBagsCount,
    usExciseTax,
    tsaSecurityFee,
    passengerFacilityCharge,
    grandTotal,
    walletApplied,
    amountDueOnCard,
    rewardCashbackEstimate,
  };
}

export function validateLuhn(digits: string): boolean {
  const clean = digits.replace(/\D/g, '');
  if (clean.length < 13 || clean.length > 19) return false;
  let sum = 0;
  let shouldDouble = false;
  for (let i = clean.length - 1; i >= 0; i--) {
    let digit = parseInt(clean.charAt(i), 10);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

export function detectCardBrand(digits: string): string {
  const clean = digits.replace(/\D/g, '');
  if (/^4/.test(clean)) return 'Visa';
  if (/^5[1-5]/.test(clean) || /^2[2-7]/.test(clean)) return 'Mastercard';
  if (/^3[47]/.test(clean)) return 'American Express';
  if (/^6(?:011|5)/.test(clean)) return 'Discover';
  return 'Card';
}

function validateCardInputs(params: {
  cardNumber: string;
  expMonth: string;
  expYear: string;
  cvc: string;
  billingZip: string;
}): { cleanDigits: string; cardBrand: string; cardLast4: string } {
  const cleanDigits = params.cardNumber.replace(/\D/g, '');
  if (!validateLuhn(cleanDigits)) {
    throw new Error('Card number failed Luhn verification. Please check the digits.');
  }

  const expM = parseInt(params.expMonth, 10);
  const expY = parseInt(params.expYear, 10);
  const fullYear = expY < 100 ? 2000 + expY : expY;
  const nowDate = new Date();
  if (
    Number.isNaN(expM) ||
    Number.isNaN(fullYear) ||
    expM < 1 ||
    expM > 12 ||
    fullYear < nowDate.getFullYear() ||
    (fullYear === nowDate.getFullYear() && expM < nowDate.getMonth() + 1)
  ) {
    throw new Error('Card expiration date is invalid or expired.');
  }

  const cleanCvc = params.cvc.replace(/\D/g, '');
  if (cleanCvc.length < 3 || cleanCvc.length > 4) {
    throw new Error('Security code (CVC) must be 3 or 4 digits.');
  }

  if (!/^\d{5}(-\d{4})?$/.test(params.billingZip.trim())) {
    throw new Error('Please enter a valid 5-digit US billing ZIP code.');
  }

  return {
    cleanDigits,
    cardBrand: detectCardBrand(cleanDigits),
    cardLast4: cleanDigits.slice(-4),
  };
}

function signWebhookPayload(payload: Record<string, unknown>): string {
  const timestamp = Math.floor(Date.now() / 1000);
  const body = `${timestamp}.${JSON.stringify(payload)}`;
  const hmac = crypto.createHmac('sha256', RUNTIME_WEBHOOK_SECRET).update(body).digest('hex');
  return `t=${timestamp},v1=${hmac}`;
}

function createWebhookEvent(
  type: WebhookEventRecord['type'],
  payload: Record<string, unknown>
): WebhookEventRecord {
  return {
    id: `evt_${crypto.randomBytes(8).toString('hex')}`,
    type,
    signature: signWebhookPayload(payload),
    payload,
    createdAt: new Date().toISOString(),
  };
}

function generatePNR(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let pnr = '';
  for (let i = 0; i < 6; i++) {
    pnr += chars[crypto.randomInt(0, chars.length)];
  }
  return pnr;
}

export function isCustomerRepeatTraveler(
  bookings: BookingRecord[],
  userId?: string,
  email?: string
): boolean {
  const cleanEmail = email?.trim().toLowerCase();
  return bookings.some(
    (b) =>
      b.status !== 'REFUNDED' &&
      b.status !== 'CANCELLED' &&
      ((userId && b.userId === userId) ||
        (cleanEmail && b.passengers.some((p) => p.email.trim().toLowerCase() === cleanEmail)))
  );
}

export async function createPaymentIntent(input: {
  userId?: string;
  outboundFlightId: string;
  returnFlightId?: string;
  fareId: FareTierId;
  passengers: PassengerInput[];
  selectedSeatsOutbound: string[];
  selectedSeatsReturn: string[];
  checkedBagsCount: number;
  extraBagsPerPassenger?: number[];
  couponCode?: string;
  useWalletBalance?: boolean;
}): Promise<PaymentIntentRecord> {
  const outboundFlight = findFlightOfferById(input.outboundFlightId);
  if (!outboundFlight) {
    throw new Error('Selected outbound flight was not found.');
  }

  let returnFlight: FlightOffer | undefined;
  if (input.returnFlightId) {
    returnFlight = findFlightOfferById(input.returnFlightId);
    if (!returnFlight) {
      throw new Error('Selected return flight was not found.');
    }
  }

  if (!Array.isArray(input.passengers) || input.passengers.length < 1 || input.passengers.length > 6) {
    throw new Error('Between 1 and 6 passengers are required.');
  }

  for (const p of input.passengers) {
    if (!p.firstName?.trim() || !p.lastName?.trim() || !p.email?.includes('@')) {
      throw new Error('All passengers must provide valid first name, last name, and email.');
    }
  }

  const db = await readDb();
  const occupiedOutbound = db.seatLocks[outboundFlight.id] || [];
  const occupiedReturn = returnFlight ? db.seatLocks[returnFlight.id] || [] : [];
  const authUser = input.userId ? db.users.find((u) => u.id === input.userId) : undefined;
  const primaryEmail = input.passengers[0]?.email || authUser?.email;
  const isRepeatCustomer = isCustomerRepeatTraveler(db.bookings, authUser?.id, primaryEmail);

  const breakdown = calculateAuthoritativeBreakdown({
    outboundFlight,
    returnFlight,
    fareId: input.fareId,
    passengerCount: input.passengers.length,
    selectedSeatsOutbound: input.selectedSeatsOutbound,
    selectedSeatsReturn: input.selectedSeatsReturn,
    checkedBagsCount: input.checkedBagsCount,
    extraBagsPerPassenger: input.extraBagsPerPassenger,
    couponCode: input.couponCode,
    isRepeatCustomer,
    occupiedOutbound,
    occupiedReturn,
    availableWalletBalance: authUser?.walletBalance || 0,
    useWalletBalance: Boolean(input.useWalletBalance && authUser),
  });

  const walletApplied = breakdown.walletApplied || 0;
  const amountChargedToCard = breakdown.amountDueOnCard ?? breakdown.grandTotal;
  const rewardEarned = authUser ? roundCurrency(breakdown.grandTotal * 0.02) : 0;

  const gatewayPreference: 'wayfare_pay' | 'stripe' = db.settings?.paymentGateway ?? 'wayfare_pay';
  let provider: 'wayfare_pay' | 'stripe' = 'wayfare_pay';
  let intentId = `pi_wf_${crypto.randomBytes(10).toString('hex')}`;

  if (
    gatewayPreference === 'stripe' &&
    amountChargedToCard > 0 &&
    process.env.STRIPE_SECRET_KEY?.startsWith('sk_')
  ) {
    try {
      const bodyParams = new URLSearchParams({
        amount: String(Math.round(amountChargedToCard * 100)),
        currency: 'usd',
        'metadata[route]': `${outboundFlight.origin.code}-${outboundFlight.destination.code}`,
      });
      const stripeRes = await fetch('https://api.stripe.com/v1/payment_intents', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: bodyParams.toString(),
      });
      if (stripeRes.ok) {
        const stripeJson = (await stripeRes.json()) as { id: string };
        intentId = stripeJson.id;
        provider = 'stripe';
      }
    } catch {
      // Fallback cleanly to Wayfare Pay Gateway
    }
  }

  const now = new Date().toISOString();
  const record: PaymentIntentRecord = {
    id: intentId,
    userId: authUser?.id,
    status: 'requires_payment_method',
    amount: breakdown.grandTotal,
    walletApplied,
    amountChargedToCard,
    rewardEarned,
    currency: 'usd',
    provider,
    outboundFlightId: outboundFlight.id,
    returnFlightId: returnFlight?.id,
    fareId: input.fareId,
    passengerCount: input.passengers.length,
    selectedSeats: input.selectedSeatsOutbound,
    checkedBagsCount: input.checkedBagsCount,
    breakdown,
    passengers: input.passengers,
    createdAt: now,
    updatedAt: now,
  };

  await mutateDb((draft) => {
    draft.paymentIntents.unshift(record);
    draft.webhooks.unshift(
      createWebhookEvent('payment_intent.created', {
        paymentIntentId: record.id,
        amount: record.amount,
        walletApplied: record.walletApplied,
        amountChargedToCard: record.amountChargedToCard,
        currency: record.currency,
        provider: record.provider,
      })
    );
    if (draft.webhooks.length > 50) draft.webhooks.length = 50;
  });

  return record;
}

export async function confirmPaymentIntentAndTicket(params: {
  paymentIntentId: string;
  cardNumber: string;
  expMonth: string;
  expYear: string;
  cvc: string;
  billingZip: string;
  selectedSeatsOutbound: string[];
  selectedSeatsReturn: string[];
}): Promise<{
  paymentIntent: PaymentIntentRecord;
  booking: BookingRecord;
  updatedUser?: UserProfile;
}> {
  return mutateDb((draft) => {
    const intent = draft.paymentIntents.find((pi) => pi.id === params.paymentIntentId);
    if (!intent) {
      throw new Error('Payment intent not found.');
    }
    if (intent.status === 'succeeded' && intent.pnr) {
      const existingBooking = draft.bookings.find((b) => b.pnr === intent.pnr);
      if (existingBooking) {
        const u = intent.userId ? draft.users.find((x) => x.id === intent.userId) : undefined;
        return {
          paymentIntent: intent,
          booking: existingBooking,
          updatedUser: u ? toPublicUser(u) : undefined,
        };
      }
    }

    let cardBrand = 'Wayfare Wallet';
    let cardLast4 = 'WLLT';

    if (intent.amountChargedToCard > 0) {
      const validated = validateCardInputs({
        cardNumber: params.cardNumber,
        expMonth: params.expMonth,
        expYear: params.expYear,
        cvc: params.cvc,
        billingZip: params.billingZip,
      });
      cardBrand = validated.cardBrand;
      cardLast4 = validated.cardLast4;
    }

    const outboundFlight = findFlightOfferById(intent.outboundFlightId);
    if (!outboundFlight) throw new Error('Outbound flight expired.');
    const returnFlight = intent.returnFlightId ? findFlightOfferById(intent.returnFlightId) : undefined;

    const currentOutLocks = new Set(draft.seatLocks[outboundFlight.id] || []);
    for (const seat of params.selectedSeatsOutbound) {
      if (currentOutLocks.has(seat)) {
        throw new Error(`Seat ${seat} was reserved by another traveler. Please pick another seat.`);
      }
    }
    if (returnFlight) {
      const currentRetLocks = new Set(draft.seatLocks[returnFlight.id] || []);
      for (const seat of params.selectedSeatsReturn) {
        if (currentRetLocks.has(seat)) {
          throw new Error(`Return seat ${seat} was reserved by another traveler.`);
        }
      }
    }

    const user = intent.userId ? draft.users.find((u) => u.id === intent.userId) : undefined;
    if (intent.walletApplied > 0) {
      if (!user || user.walletBalance < intent.walletApplied) {
        throw new Error('Insufficient Wayfare Wallet balance for redemption.');
      }
    }

    const transactionId = `txn_wf_${crypto.randomBytes(8).toString('hex')}`;
    const pnr = generatePNR();
    const eTicketNumber = `006-${crypto.randomInt(1000000000, 9999999999)}`;
    const nowIso = new Date().toISOString();

    intent.status = 'succeeded';
    intent.cardBrand = cardBrand;
    intent.cardLast4 = cardLast4;
    intent.transactionId = transactionId;
    intent.pnr = pnr;
    intent.updatedAt = nowIso;

    draft.seatLocks[outboundFlight.id] = [
      ...(draft.seatLocks[outboundFlight.id] || []),
      ...params.selectedSeatsOutbound,
    ];
    if (returnFlight) {
      draft.seatLocks[returnFlight.id] = [
        ...(draft.seatLocks[returnFlight.id] || []),
        ...params.selectedSeatsReturn,
      ];
    }

    // Apply Wallet debit + 2% booking reward cashback atomically
    let rewardEarned = 0;
    if (user) {
      if (intent.walletApplied > 0) {
        user.walletBalance = roundCurrency(user.walletBalance - intent.walletApplied);
        const debitTx: WalletTransaction = {
          id: `wtx_${crypto.randomBytes(6).toString('hex')}`,
          userId: user.id,
          type: 'ticket_redemption',
          amount: -intent.walletApplied,
          description: `Applied to booking ${pnr} (${outboundFlight.origin.code} to ${outboundFlight.destination.code})`,
          pnr,
          createdAt: nowIso,
        };
        draft.walletTransactions.unshift(debitTx);
      }

      // 2% of total ticket booking amount added to user's wallet
      rewardEarned = roundCurrency(intent.breakdown.grandTotal * 0.02);
      if (rewardEarned > 0) {
        user.walletBalance = roundCurrency(user.walletBalance + rewardEarned);
        user.totalRewardsEarned = roundCurrency(user.totalRewardsEarned + rewardEarned);
        const rewardTx: WalletTransaction = {
          id: `wtx_${crypto.randomBytes(6).toString('hex')}`,
          userId: user.id,
          type: 'reward_cashback',
          amount: rewardEarned,
          description: `2% booking reward for ${pnr} (${outboundFlight.origin.code} to ${outboundFlight.destination.code})`,
          pnr,
          createdAt: nowIso,
        };
        draft.walletTransactions.unshift(rewardTx);
      }
      intent.rewardEarned = rewardEarned;
    }

    const fareObj = outboundFlight.fares.find((f) => f.id === intent.fareId) || outboundFlight.fares[1];
    const gateNum = `${['A', 'B', 'C', 'D'][crypto.randomInt(0, 4)]}${crypto.randomInt(4, 38)}`;

    const booking: BookingRecord = {
      pnr,
      userId: user?.id,
      eTicketNumber,
      status: 'CONFIRMED',
      tripType: returnFlight ? 'round-trip' : 'one-way',
      outboundFlight,
      returnFlight,
      fareTier: intent.fareId,
      fareName: fareObj.name,
      passengers: intent.passengers,
      selectedSeatsOutbound: params.selectedSeatsOutbound,
      selectedSeatsReturn: params.selectedSeatsReturn,
      checkedBagsCount: intent.checkedBagsCount,
      breakdown: intent.breakdown,
      walletApplied: intent.walletApplied,
      amountChargedToCard: intent.amountChargedToCard,
      rewardEarned,
      paymentIntentId: intent.id,
      transactionId,
      cardBrand,
      cardLast4,
      gate: gateNum,
      boardingGroup: intent.fareId === 'first' ? 'Group 1' : intent.fareId === 'main' ? 'Group 3' : 'Group 6',
      createdAt: nowIso,
    };

    draft.bookings.unshift(booking);
    draft.webhooks.unshift(
      createWebhookEvent('booking.ticketed', {
        pnr: booking.pnr,
        eTicketNumber: booking.eTicketNumber,
        route: `${outboundFlight.origin.code}-${outboundFlight.destination.code}`,
      }),
      createWebhookEvent('payment_intent.succeeded', {
        paymentIntentId: intent.id,
        transactionId,
        amountChargedToCard: intent.amountChargedToCard,
        walletApplied: intent.walletApplied,
        cardBrand,
        cardLast4,
      })
    );

    if (user && rewardEarned > 0) {
      draft.webhooks.unshift(
        createWebhookEvent('wallet.reward_credited', {
          userId: user.id,
          pnr: booking.pnr,
          rewardAmount: rewardEarned,
          newWalletBalance: user.walletBalance,
        })
      );
    }

    if (draft.webhooks.length > 50) draft.webhooks.length = 50;

    return {
      paymentIntent: intent,
      booking,
      updatedUser: user ? toPublicUser(user) : undefined,
    };
  });
}

export async function topUpUserWallet(params: {
  userId: string;
  amount: number;
  cardNumber: string;
  expMonth: string;
  expYear: string;
  cvc: string;
  billingZip: string;
}): Promise<{ user: UserProfile; transaction: WalletTransaction }> {
  const cleanAmount = roundCurrency(params.amount);
  if (Number.isNaN(cleanAmount) || cleanAmount < 10 || cleanAmount > 2500) {
    throw new Error('Wallet top-up amount must be between $10 and $2,500.');
  }

  const validated = validateCardInputs({
    cardNumber: params.cardNumber,
    expMonth: params.expMonth,
    expYear: params.expYear,
    cvc: params.cvc,
    billingZip: params.billingZip,
  });

  return mutateDb((draft) => {
    const user = draft.users.find((u) => u.id === params.userId);
    if (!user) throw new Error('Account not found.');

    const nowIso = new Date().toISOString();
    user.walletBalance = roundCurrency(user.walletBalance + cleanAmount);

    const tx: WalletTransaction = {
      id: `wtx_${crypto.randomBytes(6).toString('hex')}`,
      userId: user.id,
      type: 'top_up',
      amount: cleanAmount,
      description: `Wallet top-up via ${validated.cardBrand} ···· ${validated.cardLast4}`,
      createdAt: nowIso,
    };

    draft.walletTransactions.unshift(tx);
    return { user: toPublicUser(user), transaction: tx };
  });
}

export async function refundAndCancelBooking(pnr: string): Promise<BookingRecord> {
  return mutateDb((draft) => {
    const booking = draft.bookings.find((b) => b.pnr.toUpperCase() === pnr.trim().toUpperCase());
    if (!booking) {
      throw new Error('Booking PNR not found.');
    }
    if (booking.status === 'REFUNDED' || booking.status === 'CANCELLED') {
      throw new Error('This booking has already been cancelled and refunded.');
    }

    const nowIso = new Date().toISOString();
    booking.status = 'REFUNDED';
    booking.cancelledAt = nowIso;

    if (draft.seatLocks[booking.outboundFlight.id]) {
      const toRelease = new Set(booking.selectedSeatsOutbound);
      draft.seatLocks[booking.outboundFlight.id] = draft.seatLocks[booking.outboundFlight.id].filter(
        (s) => !toRelease.has(s)
      );
    }
    if (booking.returnFlight && draft.seatLocks[booking.returnFlight.id]) {
      const toReleaseRet = new Set(booking.selectedSeatsReturn);
      draft.seatLocks[booking.returnFlight.id] = draft.seatLocks[booking.returnFlight.id].filter(
        (s) => !toReleaseRet.has(s)
      );
    }

    if (booking.userId && booking.walletApplied > 0) {
      const user = draft.users.find((u) => u.id === booking.userId);
      if (user) {
        user.walletBalance = roundCurrency(user.walletBalance + booking.walletApplied);
        draft.walletTransactions.unshift({
          id: `wtx_${crypto.randomBytes(6).toString('hex')}`,
          userId: user.id,
          type: 'refund_credit',
          amount: booking.walletApplied,
          description: `Wallet credit restored from cancelled booking ${booking.pnr}`,
          pnr: booking.pnr,
          createdAt: nowIso,
        });
      }
    }

    const intent = draft.paymentIntents.find((pi) => pi.id === booking.paymentIntentId);
    if (intent) {
      intent.status = 'refunded';
      intent.updatedAt = nowIso;
    }

    draft.webhooks.unshift(
      createWebhookEvent('charge.refunded', {
        pnr: booking.pnr,
        transactionId: booking.transactionId,
        amountRefundedToCard: booking.amountChargedToCard,
        walletRestored: booking.walletApplied,
      })
    );
    if (draft.webhooks.length > 50) draft.webhooks.length = 50;

    return booking;
  });
}

export async function checkInBooking(pnr: string): Promise<BookingRecord> {
  return mutateDb((draft) => {
    const booking = draft.bookings.find((b) => b.pnr.toUpperCase() === pnr.trim().toUpperCase());
    if (!booking) throw new Error('Booking PNR not found.');
    if (booking.status === 'REFUNDED' || booking.status === 'CANCELLED') {
      throw new Error('Cancelled bookings cannot be checked in.');
    }
    booking.status = 'CHECKED_IN';
    booking.checkedInAt = new Date().toISOString();

    draft.webhooks.unshift(
      createWebhookEvent('booking.checked_in', {
        pnr: booking.pnr,
        gate: booking.gate,
        boardingGroup: booking.boardingGroup,
      })
    );
    if (draft.webhooks.length > 50) draft.webhooks.length = 50;

    return booking;
  });
}
