import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  Mail,
} from 'lucide-react';
import {
  appendNewsletterSubscriberToSheet,
  createNewsletterSpreadsheet,
  isSafeGoogleUrl,
  listSpreadsheets,
  NEWSLETTER_TAB_TITLE,
  type DriveSpreadsheetFile,
} from '../services/googleWorkspace.ts';
import { saveNewsletterSubscriptionToFirestore } from '../services/firebaseClient.ts';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';

interface NewsletterProps {
  googleUser: User | null;
  googleToken: string | null;
  authLoading: boolean;
  onSignIn: () => Promise<void>;
  onTokenExpired: () => void;
  onOpenSheetsWorkspace?: () => void;
}

interface PendingNewsletterWrite {
  email: string;
  dealsAlert: boolean;
  travelUpdates: boolean;
  targetSpreadsheetId: string; // '__new__' or Drive file ID
  targetSpreadsheetName: string;
}

export const Newsletter: React.FC<NewsletterProps> = ({
  googleUser,
  googleToken,
  authLoading,
  onSignIn,
  onTokenExpired,
  onOpenSheetsWorkspace,
}) => {
  const [email, setEmail] = useState('');
  const [dealsAlert, setDealsAlert] = useState(true);
  const [travelUpdates, setTravelUpdates] = useState(true);

  const [spreadsheets, setSpreadsheets] = useState<DriveSpreadsheetFile[]>([]);
  const [selectedSheetId, setSelectedSheetId] = useState<string>('__new__');
  const [subscriberCount, setSubscriberCount] = useState<number | null>(null);

  const [pendingWrite, setPendingWrite] = useState<PendingNewsletterWrite | null>(null);
  const [pendingLocalEmail, setPendingLocalEmail] = useState<{
    email: string;
    dealsAlert: boolean;
    travelUpdates: boolean;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [syncedSheetUrl, setSyncedSheetUrl] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/newsletter/stats')
      .then((r) => r.json())
      .then((data) => {
        if (typeof data.subscriberCount === 'number') {
          setSubscriberCount(data.subscriberCount);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!googleToken) {
      setSpreadsheets([]);
      setSelectedSheetId('__new__');
      return;
    }

    listSpreadsheets(googleToken)
      .then((files) => {
        setSpreadsheets(files);
        const existingNewsletterSheet = files.find(
          (f) =>
            f.name.toLowerCase().includes('wayfare') &&
            f.name.toLowerCase().includes('newsletter')
        );
        if (existingNewsletterSheet) {
          setSelectedSheetId(existingNewsletterSheet.id);
        } else if (files.length > 0) {
          setSelectedSheetId('__new__');
        }
      })
      .catch(() => {
        // User can still create a new sheet if Drive listing fails
      });
  }, [googleToken]);

  const validateAndPrepare = (targetEmail: string): string | null => {
    const clean = targetEmail.trim().toLowerCase();
    if (!clean || clean.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      return 'Enter a valid email address to subscribe.';
    }
    if (!dealsAlert && !travelUpdates) {
      return 'Select at least one update preference (Flight Deals or Travel Updates).';
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setSyncedSheetUrl(null);

    const validationError = validateAndPrepare(email);
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    const cleanEmail = email.trim().toLowerCase();

    if (googleToken && googleUser) {
      const targetFile = spreadsheets.find((s) => s.id === selectedSheetId);
      setPendingWrite({
        email: cleanEmail,
        dealsAlert,
        travelUpdates,
        targetSpreadsheetId: selectedSheetId,
        targetSpreadsheetName:
          selectedSheetId === '__new__'
            ? 'Wayfare Newsletter Subscribers (New Spreadsheet)'
            : targetFile?.name || 'Selected Google Spreadsheet',
      });
      return;
    }

    // Save locally to Wayfare server first and invite Google Workspace connection to store in Google Sheet
    setSubmitting(true);
    try {
      const res = await fetch('/api/newsletter/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          dealsAlert,
          travelUpdates,
          googleSheetSynced: false,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Unable to subscribe.');

      setPendingLocalEmail({ email: cleanEmail, dealsAlert, travelUpdates });
      setSubscriberCount((prev) => (prev !== null ? prev + 1 : 1));
      setSuccessMsg(
        `${cleanEmail} is subscribed to Wayfare deals. Connect Google below to store this email in the dedicated "${NEWSLETTER_TAB_TITLE}" section of your Google Sheet.`
      );
      setEmail('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Subscription failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const confirmAndWriteToGoogleSheet = async () => {
    if (!pendingWrite || !googleToken) return;
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      let finalSheetId = pendingWrite.targetSpreadsheetId;
      let finalSheetUrl: string | undefined;

      if (pendingWrite.targetSpreadsheetId === '__new__') {
        const created = await createNewsletterSpreadsheet(
          googleToken,
          'Wayfare Newsletter Subscribers',
          [
            {
              email: pendingWrite.email,
              dealsAlert: pendingWrite.dealsAlert,
              travelUpdates: pendingWrite.travelUpdates,
            },
          ]
        );
        finalSheetId = created.spreadsheetId;
        finalSheetUrl = created.spreadsheetUrl;
      } else {
        const appended = await appendNewsletterSubscriberToSheet(
          googleToken,
          pendingWrite.targetSpreadsheetId,
          {
            email: pendingWrite.email,
            dealsAlert: pendingWrite.dealsAlert,
            travelUpdates: pendingWrite.travelUpdates,
          }
        );
        finalSheetId = appended.spreadsheetId;
        const matched = spreadsheets.find((s) => s.id === finalSheetId);
        finalSheetUrl = matched?.webViewLink;
      }

      // Persist subscription record in Firestore (strictly validated by security rules)
      try {
        await saveNewsletterSubscriptionToFirestore({
          email: pendingWrite.email,
          dealsAlert: pendingWrite.dealsAlert,
          travelUpdates: pendingWrite.travelUpdates,
          googleSheetSynced: true,
          googleSheetId: finalSheetId,
        });
      } catch {
        // Do not block Google Sheet success if Firestore write is skipped for unverified session
      }

      // Update backend record
      await fetch('/api/newsletter/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: pendingWrite.email,
          dealsAlert: pendingWrite.dealsAlert,
          travelUpdates: pendingWrite.travelUpdates,
          googleSheetSynced: true,
          googleSheetId: finalSheetId,
        }),
      }).catch(() => {});

      const refreshed = await listSpreadsheets(googleToken).catch(() => null);
      if (refreshed) {
        setSpreadsheets(refreshed);
        setSelectedSheetId(finalSheetId);
      }

      setPendingLocalEmail(null);
      setEmail('');
      setSyncedSheetUrl(finalSheetUrl || `https://docs.google.com/spreadsheets/d/${finalSheetId}`);
      setSuccessMsg(
        `Subscribed! ${pendingWrite.email} has been stored in the dedicated "${NEWSLETTER_TAB_TITLE}" section of your Google Sheet.`
      );
      setSubscriberCount((prev) => (prev !== null ? prev + 1 : 1));
      setPendingWrite(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to write to Google Sheet.';
      if (msg.toLowerCase().includes('expired') || msg.toLowerCase().includes('unauthorized')) {
        onTokenExpired();
      }
      setErrorMsg(msg);
      setPendingWrite(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label="Wayfare Newsletter"
      className="max-w-7xl mx-auto px-6 py-10"
    >
      <div className="bg-slate-950 text-white rounded-2xl p-8 md:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-6 space-y-3">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-300 uppercase tracking-wider">
            <Mail className="w-4 h-4" />
            <span>Wayfare Fare Dispatch</span>
          </div>
          <h2 className="text-2xl md:text-3xl font-bold tracking-tight font-display">
            Get US &amp; Worldwide Flight Deals and Travel Updates
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed max-w-xl">
            Receive weekly fare drops, seasonal route launches, and promo codes straight to your inbox. Every subscriber email can be stored in the dedicated{' '}
            <span className="font-mono text-emerald-300">{NEWSLETTER_TAB_TITLE}</span>{' '}
            section of your Google Sheet.
          </p>
          {subscriberCount !== null && subscriberCount > 0 && (
            <div className="text-xs text-slate-400 font-mono tabular-nums">
              {subscriberCount.toLocaleString()} active traveler subscription(s)
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white text-slate-900 rounded-xl p-6 space-y-4">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="newsletter-email"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Email Address
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  id="newsletter-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="traveler@example.com"
                  className="flex-1 h-11 px-3.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="h-11 px-5 bg-blue-700 hover:bg-blue-800 disabled:bg-slate-400 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
                >
                  {submitting ? 'Saving...' : 'Subscribe'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-5 text-xs text-slate-700">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={dealsAlert}
                  onChange={(e) => setDealsAlert(e.target.checked)}
                  className="accent-blue-700"
                />
                <span>Flight Deals &amp; Promo Codes</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={travelUpdates}
                  onChange={(e) => setTravelUpdates(e.target.checked)}
                  className="accent-blue-700"
                />
                <span>Hub &amp; Travel Updates</span>
              </label>
            </div>

            {googleToken && googleUser && (
              <div className="pt-2 border-t border-slate-100 space-y-1.5">
                <label
                  htmlFor="newsletter-sheet-target"
                  className="flex items-center justify-between text-[11px] font-medium text-slate-600"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Target Google Sheet (Section: {NEWSLETTER_TAB_TITLE})</span>
                  </span>
                  {onOpenSheetsWorkspace && (
                    <button
                      type="button"
                      onClick={onOpenSheetsWorkspace}
                      className="text-blue-700 font-semibold hover:underline"
                    >
                      Manage Sheets
                    </button>
                  )}
                </label>
                <select
                  id="newsletter-sheet-target"
                  value={selectedSheetId}
                  onChange={(e) => setSelectedSheetId(e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
                >
                  <option value="__new__">
                    + Create &quot;Wayfare Newsletter Subscribers&quot; Google Sheet
                  </option>
                  {spreadsheets.map((sheet) => (
                    <option key={sheet.id} value={sheet.id}>
                      {sheet.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </form>

          {!googleToken && (
            <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-600">
                {pendingLocalEmail
                  ? `Ready to sync ${pendingLocalEmail.email} to Google Sheets:`
                  : 'Connect Google to save subscriber emails into your Google Sheet:'}
              </div>
              <GoogleSignInButton
                onClick={onSignIn}
                disabled={authLoading}
                label="Connect Google Sheets"
              />
            </div>
          )}

          {googleToken && pendingLocalEmail && (
            <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-xs text-slate-700">
                Store <span className="font-mono font-semibold">{pendingLocalEmail.email}</span> in{' '}
                <span className="font-mono">{NEWSLETTER_TAB_TITLE}</span>?
              </span>
              <button
                type="button"
                onClick={() => {
                  const targetFile = spreadsheets.find((s) => s.id === selectedSheetId);
                  setPendingWrite({
                    email: pendingLocalEmail.email,
                    dealsAlert: pendingLocalEmail.dealsAlert,
                    travelUpdates: pendingLocalEmail.travelUpdates,
                    targetSpreadsheetId: selectedSheetId,
                    targetSpreadsheetName:
                      selectedSheetId === '__new__'
                        ? 'Wayfare Newsletter Subscribers (New Spreadsheet)'
                        : targetFile?.name || 'Selected Google Spreadsheet',
                  });
                }}
                className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                Save to Google Sheet
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 space-y-1.5">
              <div className="flex items-start gap-2 font-medium">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
              {syncedSheetUrl && isSafeGoogleUrl(syncedSheetUrl) && (
                <div>
                  <a
                    href={syncedSheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-emerald-800 underline"
                  >
                    <span>Open &quot;{NEWSLETTER_TAB_TITLE}&quot; in Google Sheets</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Mandatory Confirmation Modal before writing subscriber email to Google Sheets */}
      {pendingWrite && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="newsletter-sheet-confirm-title"
        >
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl text-slate-900">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3
                  id="newsletter-sheet-confirm-title"
                  className="text-lg font-bold text-slate-950 font-display"
                >
                  Store Subscriber Email in Google Sheet?
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {pendingWrite.targetSpreadsheetId === '__new__'
                    ? `This will create a new Google Spreadsheet ("Wayfare Newsletter Subscribers") with a dedicated "${NEWSLETTER_TAB_TITLE}" section and add the email below.`
                    : `This will ensure a dedicated "${NEWSLETTER_TAB_TITLE}" section exists in "${pendingWrite.targetSpreadsheetName}" and append the subscriber email row below.`}
                </p>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs space-y-1">
              <div>
                <span className="text-slate-500">Email:</span>{' '}
                <span className="font-mono font-semibold text-slate-900">{pendingWrite.email}</span>
              </div>
              <div>
                <span className="text-slate-500">Section / Tab:</span>{' '}
                <span className="font-mono font-semibold text-slate-900">{NEWSLETTER_TAB_TITLE}</span>
              </div>
              <div>
                <span className="text-slate-500">Preferences:</span>{' '}
                <span className="text-slate-800">
                  {[
                    pendingWrite.dealsAlert ? 'Flight Deals' : null,
                    pendingWrite.travelUpdates ? 'Travel Updates' : null,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setPendingWrite(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={confirmAndWriteToGoogleSheet}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                {submitting ? 'Saving to Sheet...' : 'Confirm & Store in Sheet'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
