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

console.log('Before Vite import');

const { createServer: createViteServer } = await import('vite');

console.log('Vite imported, creating server...');

try {
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });
  console.log('Vite server created');
} catch (viteErr) {
  console.warn('Vite dev server failed:', viteErr instanceof Error ? viteErr.message : String(viteErr));
}

console.log('Done');