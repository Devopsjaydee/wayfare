import fs from 'fs/promises';
import path from 'path';
import type {
  BookingRecord,
  CustomerReview,
  NewsletterSubscriberRecord,
  PaymentIntentRecord,
  PlatformSettings,
  PriceAlert,
  UserProfile,
  WalletTransaction,
  WebhookEventRecord,
} from '../shared/types.ts';

export interface StoredUser extends UserProfile {
  passwordHash: string;
}

interface DatabaseSchema {
  users: StoredUser[];
  walletTransactions: WalletTransaction[];
  bookings: BookingRecord[];
  paymentIntents: PaymentIntentRecord[];
  seatLocks: Record<string, string[]>;
  webhooks: WebhookEventRecord[];
  reviews: CustomerReview[];
  priceAlerts: PriceAlert[];
  newsletterSubscribers: NewsletterSubscriberRecord[];
  settings: PlatformSettings;
}

const DATA_DIR = process.env.WAYFARE_DATA_DIR
  ? path.resolve(process.env.WAYFARE_DATA_DIR)
  : process.env.VERCEL
    ? path.join('/tmp', 'wayfare-data')
    : path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'wayfare-db.json');

const SEED_REVIEWS: CustomerReview[] = [
  {
    id: 'rev_seed_1',
    authorName: 'Rachel Hernandez',
    city: 'Austin, TX',
    route: 'AUS to JFK',
    airline: 'JetBlue Airways',
    headline: 'Transparent taxes before checkout and instant seat confirmation',
    comment:
      'Booked a round-trip from Austin to New York for a client workshop. Seeing the exact TSA and PFC fees upfront saved surprises, and the 2% wallet reward posted right after ticketing.',
    rating: 5,
    createdAt: '2026-10-18T14:20:00.000Z',
  },
  {
    id: 'rev_seed_2',
    authorName: 'David Kowalski',
    city: 'Chicago, IL',
    route: 'ORD to SFO',
    airline: 'United Airlines',
    headline: 'Fastest seat map and painless boarding pass check-in',
    comment:
      'Selected extra legroom row 8 directly on the cabin map and applied my wallet credits toward the return flight. Check-in took less than thirty seconds.',
    rating: 5,
    createdAt: '2026-11-02T09:45:00.000Z',
  },
  {
    id: 'rev_seed_3',
    authorName: 'Priya Subramanian',
    city: 'Seattle, WA',
    route: 'SEA to DEN',
    airline: 'Alaska Airlines',
    headline: 'Used my 2% cashback balance on my next family trip',
    comment:
      'After three West Coast business hops, my Wayfare Wallet rewards covered the seat selection fees for our Denver weekend flight.',
    rating: 5,
    createdAt: '2026-11-12T17:10:00.000Z',
  },
];

const DEFAULT_DB: DatabaseSchema = {
  users: [],
  walletTransactions: [],
  bookings: [],
  paymentIntents: [],
  seatLocks: {},
  webhooks: [],
  reviews: SEED_REVIEWS,
  priceAlerts: [],
  newsletterSubscribers: [],
  settings: {
    paymentGateway: 'wayfare_pay',
    updatedAt: new Date().toISOString(),
  },
};

let writeQueue: Promise<void> = Promise.resolve();

async function ensureDbFile(): Promise<DatabaseSchema> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    const raw = await fs.readFile(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      walletTransactions: Array.isArray(parsed.walletTransactions) ? parsed.walletTransactions : [],
      bookings: Array.isArray(parsed.bookings) ? parsed.bookings : [],
      paymentIntents: Array.isArray(parsed.paymentIntents) ? parsed.paymentIntents : [],
      seatLocks: parsed.seatLocks && typeof parsed.seatLocks === 'object' ? parsed.seatLocks : {},
      webhooks: Array.isArray(parsed.webhooks) ? parsed.webhooks : [],
      reviews:
        Array.isArray(parsed.reviews) && parsed.reviews.length > 0 ? parsed.reviews : SEED_REVIEWS,
      priceAlerts: Array.isArray(parsed.priceAlerts) ? parsed.priceAlerts : [],
      newsletterSubscribers: Array.isArray(parsed.newsletterSubscribers)
        ? parsed.newsletterSubscribers
        : [],
      settings:
        parsed.settings &&
        (parsed.settings.paymentGateway === 'stripe' ||
          parsed.settings.paymentGateway === 'wayfare_pay')
          ? {
              paymentGateway: parsed.settings.paymentGateway,
              updatedAt: parsed.settings.updatedAt || new Date().toISOString(),
            }
          : { paymentGateway: 'wayfare_pay', updatedAt: new Date().toISOString() },
    };
  } catch {
    await fs.writeFile(DB_FILE, JSON.stringify(DEFAULT_DB, null, 2), 'utf-8');
    return structuredClone(DEFAULT_DB);
  }
}

export async function readDb(): Promise<DatabaseSchema> {
  await writeQueue;
  return ensureDbFile();
}

export async function mutateDb<T>(fn: (db: DatabaseSchema) => T | Promise<T>): Promise<T> {
  const run = async (): Promise<T> => {
    const db = await ensureDbFile();
    const result = await fn(db);
    const tmpFile = path.resolve(DATA_DIR, `wayfare-db.tmp.${process.pid}.json`);
    await fs.writeFile(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
    await fs.rename(tmpFile, DB_FILE);
    return result;
  };
  const next = writeQueue.then(run, run);
  writeQueue = next.then(() => undefined, () => undefined);
  return next;
}
