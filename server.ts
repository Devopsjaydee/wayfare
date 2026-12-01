import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import path from 'path';
import type { CabinClass, FareTierId } from './shared/types.ts';
import { findAirportByCode, searchAirports, US_AIRLINES, US_AIRPORTS } from './server/airports.ts';
import {
  type AuthenticatedRequest,
  loginUser,
  optionalAuth,
  registerUser,
  requireAuth,
  toPublicUser,
} from './server/auth.ts';
import {
  checkAdminPassword,
  issueAdminToken,
  requireAdmin,
} from './server/admin.ts';
import { mutateDb, readDb } from './server/db.ts';
import { findFlightOfferById, generateSeatMap, searchFlights } from './server/flightEngine.ts';
import {
  apiRateLimiter,
  calculateAuthoritativeBreakdown,
  checkInBooking,
  confirmPaymentIntentAndTicket,
  createPaymentIntent,
  isCustomerRepeatTraveler,
  refundAndCancelBooking,
  requestTracer,
  topUpUserWallet,
} from './server/gateway.ts';

export async function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', requestTracer, apiRateLimiter);

  // 1. Health & Gateway Metadata
  app.get('/api/health', async (_req, res) => {
    const db = await readDb();
    res.json({
      status: 'operational',
      service: 'wayfare-api-gateway',
      region: 'us-east',
      stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY?.startsWith('sk_')),
      bookingsCount: db.bookings.length,
      usersCount: db.users.length,
      webhooksLogged: db.webhooks.length,
      timestamp: new Date().toISOString(),
    });
  });

  // 2. Authentication (Signup & Login)
  app.post('/api/auth/signup', async (req, res) => {
    try {
      const { fullName = '', email = '', password = '', phone = '' } = req.body || {};
      const result = await registerUser({
        fullName: String(fullName),
        email: String(email),
        password: String(password),
        phone: String(phone),
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Signup failed.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const { email = '', password = '' } = req.body || {};
      const result = await loginUser({
        email: String(email),
        password: String(password),
      });
      res.json(result);
    } catch (err) {
      res.status(401).json({ error: err instanceof Error ? err.message : 'Login failed.' });
    }
  });

  // 3. My Account & Wallet Endpoints
  app.get('/api/account', requireAuth, async (req: AuthenticatedRequest, res) => {
    const payload = await mutateDb((db) => {
      const user = db.users.find((u) => u.id === req.authUser?.userId);
      if (!user) {
        return null;
      }

      user.lastSeenAt = new Date().toISOString();

      return {
        user: toPublicUser(user),
        walletTransactions: db.walletTransactions.filter((t) => t.userId === user.id),
        bookings: db.bookings.filter(
          (b) => b.userId === user.id || b.passengers.some((p) => p.email.toLowerCase() === user.email)
        ),
        priceAlerts: db.priceAlerts.filter((a) => a.userId === user.id),
      };
    });

    if (!payload) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    res.json(payload);
  });

  app.post('/api/wallet/topup', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { amount, cardNumber = '', expMonth = '', expYear = '', cvc = '', billingZip = '' } =
        req.body || {};
      const result = await topUpUserWallet({
        userId: req.authUser!.userId,
        amount: Number(amount),
        cardNumber: String(cardNumber),
        expMonth: String(expMonth),
        expYear: String(expYear),
        cvc: String(cvc),
        billingZip: String(billingZip),
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Wallet top-up failed.' });
    }
  });

  // 4. Price Alerts (Saved Route Watch)
  app.post('/api/price-alerts', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const originCode = String(req.body?.originCode || '').trim().toUpperCase();
      const destinationCode = String(req.body?.destinationCode || '').trim().toUpperCase();
      const targetPrice = Math.round(Number(req.body?.targetPrice));

      if (!findAirportByCode(originCode) || !findAirportByCode(destinationCode) || originCode === destinationCode) {
        res.status(400).json({ error: 'Valid distinct origin and destination codes are required.' });
        return;
      }
      if (Number.isNaN(targetPrice) || targetPrice < 40 || targetPrice > 5000) {
        res.status(400).json({ error: 'Target price must be between $40 and $5,000.' });
        return;
      }

      const todayStr = new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10);
      const sampleOffers = searchFlights({ originCode, destinationCode, date: todayStr });
      const currentLowestPrice = sampleOffers[0]?.lowestPrice || targetPrice;

      const alert = await mutateDb((draft) => {
        const created = {
          id: `alrt_${crypto.randomBytes(6).toString('hex')}`,
          userId: req.authUser!.userId,
          originCode,
          destinationCode,
          targetPrice,
          currentLowestPrice,
          createdAt: new Date().toISOString(),
        };
        draft.priceAlerts.unshift(created);
        return created;
      });

      res.status(201).json({ alert });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create price alert.' });
    }
  });

  app.delete('/api/price-alerts/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
    const removed = await mutateDb((draft) => {
      const idx = draft.priceAlerts.findIndex(
        (a) => a.id === req.params.id && a.userId === req.authUser!.userId
      );
      if (idx === -1) return false;
      draft.priceAlerts.splice(idx, 1);
      return true;
    });

    if (!removed) {
      res.status(404).json({ error: 'Price alert not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  // 5. Customer Reviews
  app.get('/api/reviews', async (_req, res) => {
    const db = await readDb();
    res.json({ reviews: db.reviews });
  });

  app.post('/api/reviews', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const city = String(req.body?.city || '').trim();
      const route = String(req.body?.route || '').trim();
      const airline = String(req.body?.airline || '').trim();
      const headline = String(req.body?.headline || '').trim();
      const comment = String(req.body?.comment || '').trim();
      const rating = Math.min(5, Math.max(1, Math.round(Number(req.body?.rating) || 5)));

      if (!city || !route || !headline || comment.length < 10) {
        res.status(400).json({ error: 'City, route, headline, and review comment (min 10 chars) are required.' });
        return;
      }

      const db = await readDb();
      const user = db.users.find((u) => u.id === req.authUser!.userId);
      if (!user) {
        res.status(401).json({ error: 'User not found.' });
        return;
      }

      const review = await mutateDb((draft) => {
        const created = {
          id: `rev_${crypto.randomBytes(6).toString('hex')}`,
          authorName: user.fullName,
          city,
          route: route.toUpperCase(),
          airline: airline || 'US Domestic Carrier',
          headline,
          comment,
          rating,
          createdAt: new Date().toISOString(),
        };
        draft.reviews.unshift(created);
        return created;
      });

      res.status(201).json({ review });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to submit review.' });
    }
  });

  // 6. Live US Flight Status Tracker
  app.get('/api/flight-status', (req, res) => {
    const queryFlight = typeof req.query.flightNumber === 'string' ? req.query.flightNumber.trim().toUpperCase() : '';
    const origin = typeof req.query.origin === 'string' ? req.query.origin.trim().toUpperCase() : 'JFK';
    const destination =
      typeof req.query.destination === 'string' ? req.query.destination.trim().toUpperCase() : 'LAX';

    const todayStr = new Date().toISOString().slice(0, 10);
    const origAirport = findAirportByCode(origin) || US_AIRPORTS[0];
    const destAirport = findAirportByCode(destination) || US_AIRPORTS[3];

    if (origAirport.code === destAirport.code) {
      res.status(400).json({ error: 'Origin and destination airports must differ.' });
      return;
    }

    const offers = searchFlights({
      originCode: origAirport.code,
      destinationCode: destAirport.code,
      date: todayStr,
    });

    const statuses = offers.slice(0, 6).map((o, idx) => {
      const seg = o.segments[0];
      const statusPool: Array<'On Time' | 'Boarding' | 'Delayed 15m'> = ['On Time', 'On Time', 'Boarding', 'On Time', 'Delayed 15m', 'On Time'];
      const status = statusPool[idx % statusPool.length];
      return {
        flightNumber: queryFlight && idx === 0 ? queryFlight : seg.flightNumber,
        airlineName: queryFlight && idx === 0
          ? US_AIRLINES[queryFlight.slice(0, 2)]?.name || seg.airline.name
          : seg.airline.name,
        airlineCode: seg.airline.code,
        originCode: o.origin.code,
        originCity: `${o.origin.city}, ${o.origin.state}`,
        destinationCode: o.destination.code,
        destinationCity: `${o.destination.city}, ${o.destination.state}`,
        scheduledDeparture: seg.departureTime,
        estimatedDeparture: seg.departureTime,
        scheduledArrival: o.segments[o.segments.length - 1].arrivalTime,
        estimatedArrival: o.segments[o.segments.length - 1].arrivalTime,
        status,
        gate: `${['A', 'B', 'C', 'D'][idx % 4]}${12 + idx * 3}`,
        terminal: seg.terminalOrigin,
        baggageClaim: `Carousel ${2 + (idx % 6)}`,
        aircraft: seg.aircraft,
      };
    });

    res.json({ flights: statuses, updatedAt: new Date().toISOString() });
  });

  // 7. US Airports Directory
  app.get('/api/airports', (req, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q : '';
    const airports = searchAirports(query);
    res.json({ airports, count: airports.length });
  });

  // 8. Flight Search Engine
  app.get('/api/flights/search', (req, res) => {
    const origin = typeof req.query.origin === 'string' ? req.query.origin.trim().toUpperCase() : '';
    const destination =
      typeof req.query.destination === 'string' ? req.query.destination.trim().toUpperCase() : '';
    const date = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    const returnDate = typeof req.query.returnDate === 'string' ? req.query.returnDate.trim() : '';
    const cabinParam = typeof req.query.cabin === 'string' ? req.query.cabin : 'economy';
    const passengers = Math.min(6, Math.max(1, Number(req.query.passengers) || 1));

    if (!findAirportByCode(origin) || !findAirportByCode(destination)) {
      res.status(400).json({ error: 'Valid US origin and destination airport codes are required.' });
      return;
    }
    if (origin === destination) {
      res.status(400).json({ error: 'Origin and destination airports must be different.' });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res.status(400).json({ error: 'Valid departure date (YYYY-MM-DD) is required.' });
      return;
    }

    const cabin: CabinClass =
      cabinParam === 'first' || cabinParam === 'premium_economy' ? cabinParam : 'economy';

    const outboundOffers = searchFlights({
      originCode: origin,
      destinationCode: destination,
      date,
      cabin,
    });

    let returnOffers: ReturnType<typeof searchFlights> = [];
    if (returnDate && /^\d{4}-\d{2}-\d{2}$/.test(returnDate)) {
      returnOffers = searchFlights({
        originCode: destination,
        destinationCode: origin,
        date: returnDate,
        cabin,
      });
    }

    res.json({
      query: { origin, destination, date, returnDate: returnDate || null, cabin, passengers },
      outbound: outboundOffers,
      returnFlights: returnOffers,
    });
  });

  // 9. Live Aircraft Seat Map
  app.get('/api/flights/:flightId/seats', async (req, res) => {
    const { flightId } = req.params;
    const offer = findFlightOfferById(flightId);
    if (!offer) {
      res.status(404).json({ error: 'Flight offer not found.' });
      return;
    }
    const db = await readDb();
    const persistedOccupied = db.seatLocks[flightId] || [];
    const seats = generateSeatMap(flightId, persistedOccupied);
    res.json({ flightId, seats, totalSeats: seats.length, availableSeats: seats.filter((s) => !s.occupied).length });
  });

  // 10. Server-Authoritative Fare, Tax, Coupon & Wallet Quote
  app.post('/api/gateway/quote', optionalAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const {
        outboundFlightId,
        returnFlightId,
        fareId = 'main',
        passengerCount = 1,
        selectedSeatsOutbound = [],
        selectedSeatsReturn = [],
        checkedBagsCount = 0,
        extraBagsPerPassenger,
        couponCode = '',
        primaryEmail = '',
        useWalletBalance = false,
      } = req.body || {};

      const outboundFlight = findFlightOfferById(String(outboundFlightId || ''));
      if (!outboundFlight) {
        res.status(400).json({ error: 'Valid outboundFlightId is required.' });
        return;
      }
      const returnFlight = returnFlightId ? findFlightOfferById(String(returnFlightId)) : undefined;
      const db = await readDb();
      const authUser = req.authUser
        ? db.users.find((u) => u.id === req.authUser!.userId)
        : undefined;
      const lookupEmail = String(primaryEmail || authUser?.email || '');
      const isRepeatCustomer = isCustomerRepeatTraveler(db.bookings, authUser?.id, lookupEmail);

      const breakdown = calculateAuthoritativeBreakdown({
        outboundFlight,
        returnFlight,
        fareId: fareId as FareTierId,
        passengerCount: Math.min(6, Math.max(1, Number(passengerCount) || 1)),
        selectedSeatsOutbound: Array.isArray(selectedSeatsOutbound) ? selectedSeatsOutbound : [],
        selectedSeatsReturn: Array.isArray(selectedSeatsReturn) ? selectedSeatsReturn : [],
        checkedBagsCount: Math.max(0, Number(checkedBagsCount) || 0),
        extraBagsPerPassenger: Array.isArray(extraBagsPerPassenger) ? extraBagsPerPassenger : undefined,
        couponCode: String(couponCode || ''),
        isRepeatCustomer,
        occupiedOutbound: db.seatLocks[outboundFlight.id] || [],
        occupiedReturn: returnFlight ? db.seatLocks[returnFlight.id] || [] : [],
        availableWalletBalance: authUser?.walletBalance || 0,
        useWalletBalance: Boolean(useWalletBalance && authUser),
      });

      res.json({ breakdown });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to calculate fare quote.' });
    }
  });

  // 11. Payment Gateway: Create PaymentIntent
  app.post('/api/gateway/payment-intents', optionalAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const {
        outboundFlightId,
        returnFlightId,
        fareId,
        passengers,
        selectedSeatsOutbound = [],
        selectedSeatsReturn = [],
        checkedBagsCount = 0,
        extraBagsPerPassenger,
        couponCode = '',
        useWalletBalance = false,
      } = req.body || {};

      const intent = await createPaymentIntent({
        userId: req.authUser?.userId,
        outboundFlightId: String(outboundFlightId || ''),
        returnFlightId: returnFlightId ? String(returnFlightId) : undefined,
        fareId: (fareId || 'main') as FareTierId,
        passengers,
        selectedSeatsOutbound: Array.isArray(selectedSeatsOutbound) ? selectedSeatsOutbound : [],
        selectedSeatsReturn: Array.isArray(selectedSeatsReturn) ? selectedSeatsReturn : [],
        checkedBagsCount: Math.max(0, Number(checkedBagsCount) || 0),
        extraBagsPerPassenger: Array.isArray(extraBagsPerPassenger) ? extraBagsPerPassenger : undefined,
        couponCode: String(couponCode || ''),
        useWalletBalance: Boolean(useWalletBalance),
      });

      res.status(201).json({ paymentIntent: intent });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create payment intent.' });
    }
  });

  // 12. Payment Gateway: Confirm & Capture + Issue Ticket + Credit 2% Wallet Reward
  app.post('/api/gateway/payment-intents/:id/confirm', async (req, res) => {
    try {
      const { id } = req.params;
      const {
        cardNumber = '',
        expMonth = '',
        expYear = '',
        cvc = '',
        billingZip = '',
        selectedSeatsOutbound = [],
        selectedSeatsReturn = [],
      } = req.body || {};

      const result = await confirmPaymentIntentAndTicket({
        paymentIntentId: id,
        cardNumber: String(cardNumber),
        expMonth: String(expMonth),
        expYear: String(expYear),
        cvc: String(cvc),
        billingZip: String(billingZip),
        selectedSeatsOutbound: Array.isArray(selectedSeatsOutbound) ? selectedSeatsOutbound : [],
        selectedSeatsReturn: Array.isArray(selectedSeatsReturn) ? selectedSeatsReturn : [],
      });

      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Payment authorization declined.' });
    }
  });

  // 13. Payment Gateway: Refund & Cancel Booking
  app.post('/api/gateway/refunds', async (req, res) => {
    try {
      const pnr = typeof req.body?.pnr === 'string' ? req.body.pnr : '';
      if (!pnr.trim()) {
        res.status(400).json({ error: 'Booking PNR is required for refund.' });
        return;
      }
      const booking = await refundAndCancelBooking(pnr);
      res.json({ booking, message: 'Ticket cancelled and funds refunded via Wayfare Pay Gateway.' });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Refund failed.' });
    }
  });

  // 14. Payment Gateway: Webhook Audit Log
  app.get('/api/gateway/webhooks', async (_req, res) => {
    const db = await readDb();
    res.json({
      webhooks: db.webhooks,
      recentIntents: db.paymentIntents.slice(0, 15).map((pi) => ({
        id: pi.id,
        status: pi.status,
        amount: pi.amount,
        walletApplied: pi.walletApplied,
        rewardEarned: pi.rewardEarned,
        currency: pi.currency,
        provider: pi.provider,
        cardBrand: pi.cardBrand,
        cardLast4: pi.cardLast4,
        transactionId: pi.transactionId,
        pnr: pi.pnr,
        createdAt: pi.createdAt,
      })),
    });
  });

  // 15. Bookings Management & Online Check-in
  app.get('/api/bookings', optionalAuth, async (req: AuthenticatedRequest, res) => {
    const db = await readDb();
    if (req.authUser) {
      const userBookings = db.bookings.filter(
        (b) =>
          b.userId === req.authUser!.userId ||
          b.passengers.some((p) => p.email.toLowerCase() === req.authUser!.email)
      );
      res.json({ bookings: userBookings });
      return;
    }
    res.json({ bookings: db.bookings.slice(0, 10) });
  });

  app.get('/api/bookings/:pnr', async (req, res) => {
    const pnr = req.params.pnr.trim().toUpperCase();
    const lastName = typeof req.query.lastName === 'string' ? req.query.lastName.trim().toLowerCase() : '';
    const db = await readDb();
    const booking = db.bookings.find((b) => b.pnr === pnr);

    if (!booking) {
      res.status(404).json({ error: `No reservation found for confirmation code ${pnr}.` });
      return;
    }

    if (
      lastName &&
      !booking.passengers.some((p) => p.lastName.trim().toLowerCase() === lastName)
    ) {
      res.status(403).json({ error: 'Passenger last name does not match this reservation.' });
      return;
    }

    res.json({ booking });
  });

  app.post('/api/bookings/:pnr/checkin', async (req, res) => {
    try {
      const booking = await checkInBooking(req.params.pnr);
      res.json({ booking });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to check in.' });
    }
  });

  // 16. Newsletter Subscription Endpoints (privacy-preserving: never leaks subscriber list publicly)
  app.get('/api/newsletter/stats', async (_req, res) => {
    const db = await readDb();
    res.json({ subscriberCount: db.newsletterSubscribers.length });
  });

  app.post('/api/newsletter/subscribe', async (req, res) => {
    try {
      const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const dealsAlert = Boolean(req.body?.dealsAlert ?? true);
      const travelUpdates = Boolean(req.body?.travelUpdates ?? true);
      const googleSheetSynced = Boolean(req.body?.googleSheetSynced ?? false);
      const googleSheetId =
        typeof req.body?.googleSheetId === 'string' ? req.body.googleSheetId.trim().slice(0, 128) : undefined;

      if (!rawEmail || rawEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }

      const subscriber = await mutateDb((db) => {
        const existing = db.newsletterSubscribers.find((s) => s.email === rawEmail);
        if (existing) {
          existing.dealsAlert = dealsAlert;
          existing.travelUpdates = travelUpdates;
          if (googleSheetSynced) {
            existing.googleSheetSynced = true;
            if (googleSheetId) existing.googleSheetId = googleSheetId;
          }
          return existing;
        }
        const record = {
          id: `nls_${crypto.randomUUID().slice(0, 12)}`,
          email: rawEmail,
          dealsAlert,
          travelUpdates,
          googleSheetSynced,
          ...(googleSheetId ? { googleSheetId } : {}),
          createdAt: new Date().toISOString(),
        };
        db.newsletterSubscribers.unshift(record);
        return record;
      });

      res.status(201).json({ subscriber });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Subscription failed.' });
    }
  });

  // Admin console (served at /john). Password protected, session issued server-side.
  app.post('/api/john/login', (req, res) => {
    const { password = '' } = req.body || {};
    if (!checkAdminPassword(String(password))) {
      res.status(401).json({ error: 'Invalid admin password.' });
      return;
    }
    res.json({ token: issueAdminToken() });
  });

  app.get('/api/john/session', requireAdmin, (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/john/overview', requireAdmin, async (_req, res) => {
    const db = await readDb();
    const users = db.users.map(({ passwordHash: _passwordHash, ...user }) => user);
    const confirmedStatuses = new Set(['CONFIRMED', 'CHECKED_IN']);
    const stats = {
      users: users.length,
      bookings: db.bookings.length,
      activeBookings: db.bookings.filter((b) => confirmedStatuses.has(b.status)).length,
      cancelledBookings: db.bookings.filter((b) => b.status === 'CANCELLED' || b.status === 'REFUNDED').length,
      grossRevenue: Number(
        db.bookings
          .filter((b) => confirmedStatuses.has(b.status))
          .reduce((sum, b) => sum + b.amountChargedToCard, 0)
          .toFixed(2),
      ),
      walletLiability: Number(
        users.reduce((sum, u) => sum + u.walletBalance, 0).toFixed(2),
      ),
      rewardsIssued: Number(
        users.reduce((sum, u) => sum + u.totalRewardsEarned, 0).toFixed(2),
      ),
      paymentIntents: db.paymentIntents.length,
      webhooks: db.webhooks.length,
      newsletterSubscribers: db.newsletterSubscribers.length,
      reviews: db.reviews.length,
      priceAlerts: db.priceAlerts.length,
    };
    res.json({
      stats,
      users,
      bookings: db.bookings,
      paymentIntents: db.paymentIntents,
      webhooks: db.webhooks,
      newsletterSubscribers: db.newsletterSubscribers,
      reviews: db.reviews,
      priceAlerts: db.priceAlerts,
      walletTransactions: db.walletTransactions,
      settings: db.settings,
      integrations: {
        stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY?.startsWith('sk_')),
      },
      generatedAt: new Date().toISOString(),
    });
  });

  app.post('/api/john/settings', requireAdmin, async (req, res) => {
    const gateway = String(req.body?.paymentGateway || '');
    if (gateway !== 'wayfare_pay' && gateway !== 'stripe') {
      res.status(400).json({ error: 'Invalid payment gateway.' });
      return;
    }
    const settings = await mutateDb((db) => {
      db.settings = { paymentGateway: gateway, updatedAt: new Date().toISOString() };
      return db.settings;
    });
    res.json({
      settings,
      integrations: {
        stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY?.startsWith('sk_')),
      },
    });
  });

  app.post('/api/john/bookings/:pnr/cancel', requireAdmin, async (req, res) => {
    try {
      const booking = await refundAndCancelBooking(String(req.params.pnr));
      res.json({ booking });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to cancel booking.' });
    }
  });

  app.post('/api/john/bookings/:pnr/checkin', requireAdmin, async (req, res) => {
    try {
      const booking = await checkInBooking(String(req.params.pnr));
      res.json({ booking });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to check in booking.' });
    }
  });

  app.delete('/api/john/reviews/:id', requireAdmin, async (req, res) => {
    const id = String(req.params.id);
    const removed = await mutateDb((db) => {
      const before = db.reviews.length;
      db.reviews = db.reviews.filter((review) => review.id !== id);
      return before !== db.reviews.length;
    });
    if (!removed) {
      res.status(404).json({ error: 'Review not found.' });
      return;
    }
    res.json({ ok: true });
  });

  return app;
}

async function startServer() {
  const app = await createApp();
  const PORT = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } catch (viteErr) {
      console.warn('Vite dev server failed to start, falling back to static files:', viteErr instanceof Error ? viteErr.message : String(viteErr));
      const distPath = path.resolve(process.cwd(), 'dist');
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.resolve(distPath, 'index.html'));
      });
    }
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Wayfare full-stack server running on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error('Failed to start Wayfare server:', err);
    process.exit(1);
  });
}
