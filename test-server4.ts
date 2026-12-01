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

const app = express();
const PORT = 3000;

app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use('/api', requestTracer, apiRateLimiter);

app.get('/api/health', async (_req, res) => {
  const db = await readDb();
  res.json({
    status: 'operational',
    service: 'wayfare-api-gateway',
    region: 'us-east',
    bookingsCount: db.bookings.length,
    usersCount: db.users.length,
    webhooksLogged: db.webhooks.length,
    timestamp: new Date().toISOString(),
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Wayfare full-stack server running on http://0.0.0.0:${PORT}`);
});