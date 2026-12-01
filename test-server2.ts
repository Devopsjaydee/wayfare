import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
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

console.log('All imports loaded');