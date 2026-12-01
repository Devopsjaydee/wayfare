import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Table,
  Trash2,
  Upload,
} from 'lucide-react';
import type { BookingRecord } from '../../shared/types.ts';
import {
  appendBookingsToSheet,
  clearSheetTab,
  createWayfareSpreadsheet,
  deleteSpreadsheetFile,
  getSpreadsheetMetadata,
  isSafeGoogleUrl,
  listSpreadsheets,
  overwriteSheetWithBookings,
  readSheetValues,
  type DriveSpreadsheetFile,
  type SpreadsheetMetadata,
} from '../services/googleWorkspace.ts';
import { formatCurrencyExact } from '../utils/format.ts';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';

interface GoogleSheetsViewProps {
  googleUser: User | null;
  googleToken: string | null;
  authLoading: boolean;
  authError: string | null;
  focusedBooking?: BookingRecord | null;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onTokenExpired: () => void;
}

type PendingMutation =
  | {
      kind: 'create';
      title: string;
      bookings: BookingRecord[];
    }
  | {
      kind: 'append';
      spreadsheetId: string;
      spreadsheetTitle: string;
      tabTitle: string;
      bookings: BookingRecord[];
    }
  | {
      kind: 'overwrite';
      spreadsheetId: string;
      spreadsheetTitle: string;
      tabTitle: string;
      bookings: BookingRecord[];
    }
  | {
      kind: 'clear';
      spreadsheetId: string;
      spreadsheetTitle: string;
      tabTitle: string;
    }
  | {
      kind: 'delete';
      spreadsheetId: string;
      spreadsheetTitle: string;
    };

export const GoogleSheetsView: React.FC<GoogleSheetsViewProps> = ({
  googleUser,
  googleToken,
  authLoading,
  authError,
  focusedBooking,
  onSignIn,
  onSignOut,
  onTokenExpired,
}) => {
  const [driveFiles, setDriveFiles] = useState<DriveSpreadsheetFile[]>([]);
  const [filesLoading, setFilesLoading] = useState(false);
  const [fileQuery, setFileQuery] = useState('');
  const [manualIdInput, setManualIdInput] = useState('');

  const [selectedMeta, setSelectedMeta] = useState<SpreadsheetMetadata | null>(null);
  const [activeTabTitle, setActiveTabTitle] = useState<string>('');
  const [sheetRows, setSheetRows] = useState<string[][]>([]);
  const [sheetLoading, setSheetLoading] = useState(false);

  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [selectedPnrs, setSelectedPnrs] = useState<string[]>([]);
  const [newSheetTitle, setNewSheetTitle] = useState(
    `Wayfare Flight Bookings (${new Date().toISOString().slice(0, 10)})`
  );

  const [pendingMutation, setPendingMutation] = useState<PendingMutation | null>(null);
  const [executingMutation, setExecutingMutation] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Load persisted Wayfare bookings from backend
  useEffect(() => {
    fetch('/api/bookings')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.bookings)) {
          setBookings(data.bookings);
          if (focusedBooking) {
            setSelectedPnrs([focusedBooking.pnr]);
          } else {
            setSelectedPnrs(data.bookings.map((b: BookingRecord) => b.pnr));
          }
        }
      })
      .catch(() => {
        // Ignore transient network error; user can still view sheets
      });
  }, [focusedBooking?.pnr]);

  const handleApiError = (err: unknown) => {
    const msg = err instanceof Error ? err.message : 'Google Sheets request failed.';
    if (msg.toLowerCase().includes('expired') || msg.toLowerCase().includes('unauthorized')) {
      onTokenExpired();
    }
    setErrorMessage(msg);
  };

  const refreshDriveList = async (token: string) => {
    setFilesLoading(true);
    setErrorMessage(null);
    try {
      const files = await listSpreadsheets(token);
      setDriveFiles(files);
    } catch (err) {
      handleApiError(err);
    } finally {
      setFilesLoading(false);
    }
  };

  const loadSpreadsheet = async (token: string, spreadsheetId: string, preferredTab?: string) => {
    setSheetLoading(true);
    setErrorMessage(null);
    try {
      const meta = await getSpreadsheetMetadata(token, spreadsheetId);
      setSelectedMeta(meta);
      const tabToRead =
        preferredTab && meta.sheets.some((s) => s.title === preferredTab)
          ? preferredTab
          : meta.sheets[0]?.title || '';
      setActiveTabTitle(tabToRead);
      if (tabToRead) {
        const rows = await readSheetValues(token, meta.spreadsheetId, tabToRead, 'A1:Z100');
        setSheetRows(rows);
      } else {
        setSheetRows([]);
      }
    } catch (err) {
      handleApiError(err);
    } finally {
      setSheetLoading(false);
    }
  };

  const handleSelectTab = async (tabTitle: string) => {
    if (!googleToken || !selectedMeta) return;
    setActiveTabTitle(tabTitle);
    setSheetLoading(true);
    setErrorMessage(null);
    try {
      const rows = await readSheetValues(googleToken, selectedMeta.spreadsheetId, tabTitle, 'A1:Z100');
      setSheetRows(rows);
    } catch (err) {
      handleApiError(err);
    } finally {
      setSheetLoading(false);
    }
  };

  useEffect(() => {
    if (googleToken) {
      refreshDriveList(googleToken);
    } else {
      setDriveFiles([]);
      setSelectedMeta(null);
      setSheetRows([]);
      setActiveTabTitle('');
    }
  }, [googleToken]);

  const filteredFiles = useMemo(() => {
    const q = fileQuery.trim().toLowerCase();
    if (!q) return driveFiles;
    return driveFiles.filter((f) => f.name.toLowerCase().includes(q));
  }, [driveFiles, fileQuery]);

  const selectedBookings = useMemo(
    () => bookings.filter((b) => selectedPnrs.includes(b.pnr)),
    [bookings, selectedPnrs]
  );

  const togglePnr = (pnr: string) => {
    setSelectedPnrs((prev) =>
      prev.includes(pnr) ? prev.filter((item) => item !== pnr) : [...prev, pnr]
    );
  };

  const executeConfirmedMutation = async () => {
    if (!pendingMutation || !googleToken) return;
    setExecutingMutation(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      if (pendingMutation.kind === 'create') {
        const created = await createWayfareSpreadsheet(
          googleToken,
          pendingMutation.title,
          pendingMutation.bookings
        );
        setStatusMessage(
          `Created "${pendingMutation.title}" with ${pendingMutation.bookings.length} booking(s).`
        );
        await refreshDriveList(googleToken);
        await loadSpreadsheet(googleToken, created.spreadsheetId, created.tabTitle);
      } else if (pendingMutation.kind === 'append') {
        const count = await appendBookingsToSheet(
          googleToken,
          pendingMutation.spreadsheetId,
          pendingMutation.tabTitle,
          pendingMutation.bookings,
          true
        );
        setStatusMessage(
          `Appended ${count} booking(s) to "${pendingMutation.spreadsheetTitle}" (${pendingMutation.tabTitle}).`
        );
        await loadSpreadsheet(googleToken, pendingMutation.spreadsheetId, pendingMutation.tabTitle);
      } else if (pendingMutation.kind === 'overwrite') {
        await overwriteSheetWithBookings(
          googleToken,
          pendingMutation.spreadsheetId,
          pendingMutation.tabTitle,
          pendingMutation.bookings
        );
        setStatusMessage(
          `Replaced "${pendingMutation.tabTitle}" in "${pendingMutation.spreadsheetTitle}" with ${pendingMutation.bookings.length} booking(s).`
        );
        await loadSpreadsheet(googleToken, pendingMutation.spreadsheetId, pendingMutation.tabTitle);
      } else if (pendingMutation.kind === 'clear') {
        await clearSheetTab(
          googleToken,
          pendingMutation.spreadsheetId,
          pendingMutation.tabTitle
        );
        setStatusMessage(
          `Cleared all cell values from "${pendingMutation.tabTitle}" in "${pendingMutation.spreadsheetTitle}".`
        );
        await loadSpreadsheet(googleToken, pendingMutation.spreadsheetId, pendingMutation.tabTitle);
      } else if (pendingMutation.kind === 'delete') {
        await deleteSpreadsheetFile(googleToken, pendingMutation.spreadsheetId);
        setStatusMessage(`Deleted spreadsheet "${pendingMutation.spreadsheetTitle}" from Google Drive.`);
        setSelectedMeta(null);
        setActiveTabTitle('');
        setSheetRows([]);
        await refreshDriveList(googleToken);
      }
      setPendingMutation(null);
    } catch (err) {
      handleApiError(err);
      setPendingMutation(null);
    } finally {
      setExecutingMutation(false);
    }
  };

  if (!googleToken || !googleUser) {
    return (
      <section className="max-w-4xl mx-auto px-6 py-14">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 md:p-10 text-center space-y-5">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto">
            <FileSpreadsheet className="w-6 h-6 text-emerald-700" />
          </div>
          <div className="space-y-2 max-w-lg mx-auto">
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-950 font-display">
              Connect Google Sheets &amp; Drive
            </h1>
            <p className="text-sm text-slate-600">
              Sign in with Google to browse your spreadsheets, preview sheet tabs live, and export or sync your Wayfare flight itineraries, baggage fees, and 2% wallet rewards directly into Google Sheets.
            </p>
          </div>

          <div className="pt-1 flex justify-center">
            <GoogleSignInButton onClick={onSignIn} disabled={authLoading} />
          </div>

          {(authError || errorMessage) && (
            <div className="max-w-md mx-auto text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
              {authError || errorMessage}
            </div>
          )}

          <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-4 text-left text-xs text-slate-600">
            <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200">
              <div className="font-semibold text-slate-900">Browse Drive Files</div>
              <p className="mt-1">Select any existing spreadsheet and inspect real tab names automatically.</p>
            </div>
            <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200">
              <div className="font-semibold text-slate-900">Sync Flight Bookings</div>
              <p className="mt-1">Export PNR, flight numbers, passenger details, taxes, and rewards.</p>
            </div>
            <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200">
              <div className="font-semibold text-slate-900">Explicit Confirmation</div>
              <p className="mt-1">Every create, append, overwrite, or delete prompts before modifying Drive data.</p>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const isDestructivePending =
    pendingMutation?.kind === 'overwrite' ||
    pendingMutation?.kind === 'clear' ||
    pendingMutation?.kind === 'delete';

  return (
    <section className="max-w-7xl mx-auto px-6 py-10 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <div className="text-xs font-medium text-emerald-700">
            Google Workspace Connected · {googleUser.email}
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-950 font-display mt-1">
            Google Sheets &amp; Trip Ledger Sync
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => refreshDriveList(googleToken)}
            disabled={filesLoading}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${filesLoading ? 'animate-spin' : ''}`} />
            <span>Refresh Drive</span>
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Disconnect Google</span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900">
          {statusMessage}
        </div>
      )}

      {errorMessage && (
        <div className="px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800">
          {errorMessage}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Sidebar: Drive Spreadsheets & Booking Selection */}
        <div className="lg:col-span-4 space-y-6">
          {/* Create New Wayfare Sheet */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-950 font-display flex items-center gap-2">
              <Plus className="w-4 h-4 text-blue-700" />
              <span>Create New Spreadsheet</span>
            </h2>
            <input
              type="text"
              value={newSheetTitle}
              onChange={(e) => setNewSheetTitle(e.target.value)}
              placeholder="Spreadsheet title"
              className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
            />
            <button
              type="button"
              disabled={!newSheetTitle.trim()}
              onClick={() =>
                setPendingMutation({
                  kind: 'create',
                  title: newSheetTitle.trim(),
                  bookings: selectedBookings,
                })
              }
              className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg transition-colors"
            >
              Create Sheet with {selectedBookings.length} Selected Booking(s)
            </button>
          </div>

          {/* Wayfare Bookings Checklist */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-950 font-display">
                Wayfare Bookings ({bookings.length})
              </h2>
              {bookings.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setSelectedPnrs(
                      selectedPnrs.length === bookings.length ? [] : bookings.map((b) => b.pnr)
                    )
                  }
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  {selectedPnrs.length === bookings.length ? 'Deselect all' : 'Select all'}
                </button>
              )}
            </div>

            {bookings.length === 0 ? (
              <p className="text-xs text-slate-500">
                No Wayfare flight bookings recorded yet. You can still browse and preview any Google Sheet on the right, or create a header-ready tracking sheet above.
              </p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {bookings.map((b) => {
                  const checked = selectedPnrs.includes(b.pnr);
                  return (
                    <label
                      key={b.pnr}
                      className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'border-blue-700 bg-blue-50/50'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePnr(b.pnr)}
                        className="mt-0.5 accent-blue-700"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="font-mono font-bold text-slate-950">
                          {b.pnr} · {b.outboundFlight.origin.code} to {b.outboundFlight.destination.code}
                        </div>
                        <div className="text-slate-600 truncate">
                          {b.outboundFlight.date} · {formatCurrencyExact(b.breakdown.grandTotal)}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {/* Drive File Browser */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-emerald-700" />
              <h2 className="text-sm font-bold text-slate-950 font-display">
                Your Google Drive Spreadsheets
              </h2>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={fileQuery}
                onChange={(e) => setFileQuery(e.target.value)}
                placeholder="Filter spreadsheets by name..."
                className="w-full h-9 pl-8 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
              />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (manualIdInput.trim()) {
                  loadSpreadsheet(googleToken, manualIdInput.trim());
                }
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={manualIdInput}
                onChange={(e) => setManualIdInput(e.target.value)}
                placeholder="Or open by Spreadsheet ID..."
                className="flex-1 h-9 px-2.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
              />
              <button
                type="submit"
                className="px-3 h-9 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Open
              </button>
            </form>

            {filesLoading ? (
              <p className="text-xs text-slate-500 py-4 text-center">Loading Drive spreadsheets...</p>
            ) : filteredFiles.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No spreadsheets matched. Create one above to get started.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {filteredFiles.map((file) => {
                  const isActive = selectedMeta?.spreadsheetId === file.id;
                  return (
                    <button
                      key={file.id}
                      type="button"
                      onClick={() => loadSpreadsheet(googleToken, file.id)}
                      className={`w-full text-left py-2.5 px-2.5 rounded-lg transition-colors ${
                        isActive ? 'bg-blue-50 text-blue-950' : 'hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <div className="text-xs font-semibold truncate">{file.name}</div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5 truncate">
                        {file.modifiedTime
                          ? `Updated ${new Date(file.modifiedTime).toLocaleDateString()}`
                          : file.id}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Workspace: Selected Sheet Preview & Mutating Actions */}
        <div className="lg:col-span-8 space-y-5">
          {!selectedMeta ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
              <Table className="w-9 h-9 text-slate-300 mx-auto" />
              <h2 className="text-lg font-bold text-slate-950 font-display">
                Select a Google Spreadsheet to Inspect or Sync
              </h2>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Pick any spreadsheet from your Google Drive list on the left, enter a Spreadsheet ID, or create a brand-new Wayfare bookings sheet.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              {/* Spreadsheet Header */}
              <div className="p-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-mono text-slate-500 truncate">
                    ID: {selectedMeta.spreadsheetId}
                  </div>
                  <h2 className="text-xl font-bold text-slate-950 font-display mt-0.5">
                    {selectedMeta.title}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isSafeGoogleUrl(selectedMeta.spreadsheetUrl) && (
                    <a
                      href={selectedMeta.spreadsheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5"
                    >
                      <span>Open in Google Sheets</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      setPendingMutation({
                        kind: 'delete',
                        spreadsheetId: selectedMeta.spreadsheetId,
                        spreadsheetTitle: selectedMeta.title,
                      })
                    }
                    className="px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Sheet</span>
                  </button>
                </div>
              </div>

              {/* Tab Selector */}
              <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-slate-500 mr-1">Tabs:</span>
                  {selectedMeta.sheets.map((tab) => {
                    const active = tab.title === activeTabTitle;
                    return (
                      <button
                        key={tab.sheetId}
                        type="button"
                        onClick={() => handleSelectTab(tab.title)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                          active
                            ? 'bg-blue-700 text-white border-blue-700'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        {tab.title}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    loadSpreadsheet(googleToken, selectedMeta.spreadsheetId, activeTabTitle)
                  }
                  className="text-xs font-semibold text-blue-700 hover:underline inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Reload Tab</span>
                </button>
              </div>

              {/* Sync / Mutate Action Bar */}
              {activeTabTitle && (
                <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={selectedBookings.length === 0}
                    onClick={() =>
                      setPendingMutation({
                        kind: 'append',
                        spreadsheetId: selectedMeta.spreadsheetId,
                        spreadsheetTitle: selectedMeta.title,
                        tabTitle: activeTabTitle,
                        bookings: selectedBookings,
                      })
                    }
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-lg inline-flex items-center gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Append {selectedBookings.length} Booking(s) to "{activeTabTitle}"</span>
                  </button>

                  <button
                    type="button"
                    disabled={selectedBookings.length === 0}
                    onClick={() =>
                      setPendingMutation({
                        kind: 'overwrite',
                        spreadsheetId: selectedMeta.spreadsheetId,
                        spreadsheetTitle: selectedMeta.title,
                        tabTitle: activeTabTitle,
                        bookings: selectedBookings,
                      })
                    }
                    className="px-3.5 py-2 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 disabled:opacity-50 rounded-lg"
                  >
                    Overwrite "{activeTabTitle}" with Selected
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setPendingMutation({
                        kind: 'clear',
                        spreadsheetId: selectedMeta.spreadsheetId,
                        spreadsheetTitle: selectedMeta.title,
                        tabTitle: activeTabTitle,
                      })
                    }
                    className="px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg"
                  >
                    Clear Tab Data
                  </button>
                </div>
              )}

              {/* Live Sheet Cell Grid */}
              <div className="p-6">
                {sheetLoading ? (
                  <div className="py-12 text-center text-xs text-slate-500">
                    Reading cells from "{activeTabTitle}"...
                  </div>
                ) : sheetRows.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                    Tab "{activeTabTitle}" is currently empty. Use "Append Bookings" above to populate it.
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200">
                          <th className="px-3 py-2.5 font-mono text-slate-400 border-r border-slate-200 w-10">
                            #
                          </th>
                          {sheetRows[0].map((cell, idx) => (
                            <th
                              key={`h-${idx}`}
                              className="px-3 py-2.5 font-semibold text-slate-900 whitespace-nowrap border-r border-slate-200 last:border-r-0"
                            >
                              {cell || `Col ${idx + 1}`}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {sheetRows.slice(1).map((row, rIdx) => (
                          <tr key={`r-${rIdx}`} className="hover:bg-slate-50">
                            <td className="px-3 py-2 font-mono text-slate-400 border-r border-slate-200 tabular-nums">
                              {rIdx + 2}
                            </td>
                            {sheetRows[0].map((_, cIdx) => (
                              <td
                                key={`c-${rIdx}-${cIdx}`}
                                className="px-3 py-2 text-slate-700 whitespace-nowrap border-r border-slate-100 last:border-r-0 tabular-nums"
                              >
                                {row[cIdx] ?? ''}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Mandatory Confirmation Dialog for Mutating & Destructive Workspace Actions */}
      {pendingMutation && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="workspace-confirm-title"
        >
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  isDestructivePending
                    ? 'bg-red-50 border border-red-200 text-red-700'
                    : 'bg-blue-50 border border-blue-200 text-blue-700'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3
                  id="workspace-confirm-title"
                  className="text-lg font-bold text-slate-950 font-display"
                >
                  {pendingMutation.kind === 'create'
                    ? 'Create Google Spreadsheet?'
                    : pendingMutation.kind === 'append'
                      ? 'Append Bookings to Google Sheet?'
                      : pendingMutation.kind === 'overwrite'
                        ? 'Overwrite Google Sheet Tab?'
                        : pendingMutation.kind === 'clear'
                          ? 'Clear All Data in Sheet Tab?'
                          : 'Delete Google Spreadsheet?'}
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {pendingMutation.kind === 'create' &&
                    `This will create a new Google Spreadsheet named "${pendingMutation.title}" in your Google Drive and write ${pendingMutation.bookings.length} flight booking(s).`}
                  {pendingMutation.kind === 'append' &&
                    `This will append ${pendingMutation.bookings.length} booking row(s) to tab "${pendingMutation.tabTitle}" in "${pendingMutation.spreadsheetTitle}".`}
                  {pendingMutation.kind === 'overwrite' &&
                    `This will clear existing cells in "${pendingMutation.tabTitle}" of "${pendingMutation.spreadsheetTitle}" and write ${pendingMutation.bookings.length} booking(s). Existing content in this tab cannot be recovered unless restored via Drive history.`}
                  {pendingMutation.kind === 'clear' &&
                    `This will permanently clear all cell values in tab "${pendingMutation.tabTitle}" of "${pendingMutation.spreadsheetTitle}".`}
                  {pendingMutation.kind === 'delete' &&
                    `This will permanently delete "${pendingMutation.spreadsheetTitle}" from your Google Drive.`}
                </p>
              </div>
            </div>

            {'bookings' in pendingMutation && pendingMutation.bookings.length > 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs space-y-1 max-h-36 overflow-y-auto">
                <div className="font-semibold text-slate-700">
                  Affected Reservations ({pendingMutation.bookings.length}):
                </div>
                {pendingMutation.bookings.map((b) => (
                  <div key={b.pnr} className="font-mono text-slate-600">
                    {b.pnr} · {b.outboundFlight.origin.code} to {b.outboundFlight.destination.code} (
                    {formatCurrencyExact(b.breakdown.grandTotal)})
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={executingMutation}
                onClick={() => setPendingMutation(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={executingMutation}
                onClick={executeConfirmedMutation}
                className={`px-4 py-2 text-xs font-semibold text-white rounded-lg ${
                  isDestructivePending
                    ? 'bg-red-700 hover:bg-red-800'
                    : 'bg-blue-700 hover:bg-blue-800'
                }`}
              >
                {executingMutation
                  ? 'Updating...'
                  : isDestructivePending
                    ? 'Confirm & Proceed'
                    : 'Confirm & Sync'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
