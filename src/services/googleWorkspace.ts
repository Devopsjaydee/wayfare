import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import type { BookingRecord } from '../../shared/types.ts';
import { auth } from './firebaseClient.ts';

export const SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
];

const provider = new GoogleAuthProvider();
SCOPES.forEach((scope) => {
  provider.addScope(scope);
});
provider.setCustomParameters({
  prompt: 'consent',
});

let isSigningIn = false;
// Access token is strictly held in memory (never localStorage or sessionStorage).
let cachedAccessToken: string | null = null;

export function initGoogleAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
): () => void {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user && cachedAccessToken) {
      if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
    } else if (!isSigningIn) {
      if (!user) {
        cachedAccessToken = null;
      }
      if (onAuthFailure) onAuthFailure();
    }
  });
}

export async function googleSignIn(): Promise<{ user: User; accessToken: string }> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain a Google Workspace access token. Please try again.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

export async function googleSignOut(): Promise<void> {
  cachedAccessToken = null;
  await signOut(auth);
}

export interface DriveSpreadsheetFile {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface SheetTabInfo {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl?: string;
  sheets: SheetTabInfo[];
}

export const BOOKING_SHEET_HEADERS = [
  'PNR',
  'Status',
  'Booked At',
  'Origin',
  'Destination',
  'Depart Date',
  'Return Date',
  'Flight #',
  'Cabin & Fare',
  'Passengers',
  'Extra Bags',
  'Discount (USD)',
  '2% Wallet Reward (USD)',
  'Total Paid (USD)',
  'Payment ID',
];

export function bookingToSheetRow(b: BookingRecord): string[] {
  const outNum = b.outboundFlight.segments.map((s) => s.flightNumber).join('/');
  const retNum = b.returnFlight
    ? b.returnFlight.segments.map((s) => s.flightNumber).join('/')
    : '';
  const flightNumbers = retNum ? `${outNum} | ${retNum}` : outNum;
  const passengers = b.passengers.map((p) => `${p.firstName} ${p.lastName} (${p.email})`).join('; ');

  const matchedFare = b.outboundFlight.fares.find((f) => f.id === b.fareTier);
  const cabinLabel = matchedFare ? matchedFare.cabin : b.fareTier;

  return [
    b.pnr,
    b.status,
    new Date(b.createdAt).toLocaleString(),
    `${b.outboundFlight.origin.code} (${b.outboundFlight.origin.city})`,
    `${b.outboundFlight.destination.code} (${b.outboundFlight.destination.city})`,
    b.outboundFlight.date,
    b.returnFlight?.date || 'One-way',
    flightNumbers,
    `${cabinLabel} / ${b.fareName}`,
    passengers,
    String(b.checkedBagsCount),
    (b.breakdown.discountAmount || 0).toFixed(2),
    b.rewardEarned.toFixed(2),
    b.breakdown.grandTotal.toFixed(2),
    b.paymentIntentId,
  ];
}

export function isSafeGoogleUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'docs.google.com' || parsed.hostname === 'drive.google.com')
    );
  } catch {
    return false;
  }
}

async function googleApiFetch<T>(url: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  if (res.status === 204) {
    return {} as T;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      data?.error?.message ||
      (res.status === 401
        ? 'Your Google session expired. Please sign in with Google again.'
        : `Google API request failed (${res.status}).`);
    throw new Error(message);
  }
  return data as T;
}

export async function listSpreadsheets(token: string): Promise<DriveSpreadsheetFile[]> {
  const q = encodeURIComponent(
    "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false"
  );
  const fields = encodeURIComponent('files(id,name,modifiedTime,webViewLink)');
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&orderBy=modifiedTime%20desc&pageSize=30`;
  const data = await googleApiFetch<{ files?: DriveSpreadsheetFile[] }>(url, token);
  return data.files || [];
}

export async function getSpreadsheetMetadata(
  token: string,
  spreadsheetId: string
): Promise<SpreadsheetMetadata> {
  const fields = encodeURIComponent(
    'spreadsheetId,properties.title,spreadsheetUrl,sheets(properties(sheetId,title,gridProperties))'
  );
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=${fields}`;
  const data = await googleApiFetch<{
    spreadsheetId: string;
    properties?: { title?: string };
    spreadsheetUrl?: string;
    sheets?: Array<{
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  }>(url, token);

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Untitled Spreadsheet',
    spreadsheetUrl: data.spreadsheetUrl,
    sheets: (data.sheets || []).map((s, idx) => ({
      sheetId: s.properties?.sheetId ?? idx,
      title: s.properties?.title || `Sheet${idx + 1}`,
      rowCount: s.properties?.gridProperties?.rowCount ?? 1000,
      columnCount: s.properties?.gridProperties?.columnCount ?? 26,
    })),
  };
}

function formatA1TabRange(sheetTitle: string, range: string): string {
  const escaped = sheetTitle.replace(/'/g, "''");
  return `'${escaped}'!${range}`;
}

export async function readSheetValues(
  token: string,
  spreadsheetId: string,
  sheetTitle: string,
  range = 'A1:Z100'
): Promise<string[][]> {
  const fullRange = encodeURIComponent(formatA1TabRange(sheetTitle, range));
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${fullRange}`;
  const data = await googleApiFetch<{ values?: string[][] }>(url, token);
  return data.values || [];
}

export async function createWayfareSpreadsheet(
  token: string,
  title: string,
  bookings: BookingRecord[]
): Promise<{ spreadsheetId: string; spreadsheetUrl?: string; tabTitle: string }> {
  const tabTitle = 'Wayfare Bookings';
  const created = await googleApiFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
  }>('https://sheets.googleapis.com/v4/spreadsheets', token, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: [{ properties: { title: tabTitle } }],
    }),
  });

  const rows = [BOOKING_SHEET_HEADERS, ...bookings.map(bookingToSheetRow)];
  const range = encodeURIComponent(formatA1TabRange(tabTitle, 'A1'));
  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(created.spreadsheetId)}/values/${range}?valueInputOption=USER_ENTERED`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({ values: rows }),
    }
  );

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
    tabTitle,
  };
}

export async function appendBookingsToSheet(
  token: string,
  spreadsheetId: string,
  sheetTitle: string,
  bookings: BookingRecord[],
  includeHeaderIfEmpty: boolean
): Promise<number> {
  let rowsToAppend = bookings.map(bookingToSheetRow);

  if (includeHeaderIfEmpty) {
    const existing = await readSheetValues(token, spreadsheetId, sheetTitle, 'A1:A2');
    if (existing.length === 0) {
      rowsToAppend = [BOOKING_SHEET_HEADERS, ...rowsToAppend];
    }
  }

  if (rowsToAppend.length === 0) return 0;

  const range = encodeURIComponent(formatA1TabRange(sheetTitle, 'A1'));
  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ values: rowsToAppend }),
    }
  );

  return bookings.length;
}

export async function overwriteSheetWithBookings(
  token: string,
  spreadsheetId: string,
  sheetTitle: string,
  bookings: BookingRecord[]
): Promise<void> {
  const clearRange = encodeURIComponent(formatA1TabRange(sheetTitle, 'A1:Z1000'));
  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${clearRange}:clear`,
    token,
    { method: 'POST' }
  );

  const rows = [BOOKING_SHEET_HEADERS, ...bookings.map(bookingToSheetRow)];
  const writeRange = encodeURIComponent(formatA1TabRange(sheetTitle, 'A1'));
  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${writeRange}?valueInputOption=USER_ENTERED`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({ values: rows }),
    }
  );
}

export async function clearSheetTab(
  token: string,
  spreadsheetId: string,
  sheetTitle: string
): Promise<void> {
  const clearRange = encodeURIComponent(formatA1TabRange(sheetTitle, 'A1:Z1000'));
  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${clearRange}:clear`,
    token,
    { method: 'POST' }
  );
}

export async function deleteSpreadsheetFile(token: string, fileId: string): Promise<void> {
  await googleApiFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    token,
    { method: 'DELETE' }
  );
}

export const NEWSLETTER_TAB_TITLE = 'Newsletter Subscribers';
export const NEWSLETTER_SHEET_HEADERS = [
  'Subscribed At',
  'Email Address',
  'Flight Deals Alerts',
  'Travel Updates',
  'Source',
];

export interface NewsletterSheetEntry {
  email: string;
  dealsAlert: boolean;
  travelUpdates: boolean;
  subscribedAt?: string;
}

export async function ensureNewsletterTabInSpreadsheet(
  token: string,
  spreadsheetId: string
): Promise<{ tabTitle: string; createdNewTab: boolean }> {
  const meta = await getSpreadsheetMetadata(token, spreadsheetId);
  const existingTab = meta.sheets.find((s) => s.title === NEWSLETTER_TAB_TITLE);
  let createdNewTab = false;

  if (!existingTab) {
    await googleApiFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: [
            {
              addSheet: {
                properties: {
                  title: NEWSLETTER_TAB_TITLE,
                },
              },
            },
          ],
        }),
      }
    );
    createdNewTab = true;
  }

  const headerCheck = await readSheetValues(
    token,
    spreadsheetId,
    NEWSLETTER_TAB_TITLE,
    'A1:E1'
  );
  if (headerCheck.length === 0) {
    const headerRange = encodeURIComponent(formatA1TabRange(NEWSLETTER_TAB_TITLE, 'A1:E1'));
    await googleApiFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${headerRange}?valueInputOption=USER_ENTERED`,
      token,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [NEWSLETTER_SHEET_HEADERS] }),
      }
    );
  }

  return { tabTitle: NEWSLETTER_TAB_TITLE, createdNewTab };
}

export async function appendNewsletterSubscriberToSheet(
  token: string,
  spreadsheetId: string,
  entry: NewsletterSheetEntry
): Promise<{ spreadsheetId: string; tabTitle: string; createdNewTab: boolean }> {
  const { tabTitle, createdNewTab } = await ensureNewsletterTabInSpreadsheet(token, spreadsheetId);
  const row = [
    entry.subscribedAt || new Date().toISOString(),
    entry.email.trim().toLowerCase(),
    entry.dealsAlert ? 'Yes' : 'No',
    entry.travelUpdates ? 'Yes' : 'No',
    'Wayfare Newsletter',
  ];

  const range = encodeURIComponent(formatA1TabRange(tabTitle, 'A1'));
  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ values: [row] }),
    }
  );

  return { spreadsheetId, tabTitle, createdNewTab };
}

export async function createNewsletterSpreadsheet(
  token: string,
  title: string,
  entries: NewsletterSheetEntry[]
): Promise<{ spreadsheetId: string; spreadsheetUrl?: string; tabTitle: string }> {
  const created = await googleApiFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
  }>('https://sheets.googleapis.com/v4/spreadsheets', token, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: [{ properties: { title: NEWSLETTER_TAB_TITLE } }],
    }),
  });

  const rows = [
    NEWSLETTER_SHEET_HEADERS,
    ...entries.map((e) => [
      e.subscribedAt || new Date().toISOString(),
      e.email.trim().toLowerCase(),
      e.dealsAlert ? 'Yes' : 'No',
      e.travelUpdates ? 'Yes' : 'No',
      'Wayfare Newsletter',
    ]),
  ];

  const range = encodeURIComponent(formatA1TabRange(NEWSLETTER_TAB_TITLE, 'A1'));
  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(created.spreadsheetId)}/values/${range}?valueInputOption=USER_ENTERED`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({ values: rows }),
    }
  );

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
    tabTitle: NEWSLETTER_TAB_TITLE,
  };
}
