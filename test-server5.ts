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

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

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

  if (process.env.NODE_ENV !== 'production') {
    try {
      console.log('Creating Vite server...');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      console.log('Vite server created');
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

startServer().catch((err) => {
  console.error('Failed to start Wayfare server:', err);
  process.exit(1);
});