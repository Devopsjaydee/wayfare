import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import type {
  BookingRecord,
  CustomerReview,
  NewsletterSubscriberRecord,
  PaymentGateway,
  PaymentIntentRecord,
  PlatformSettings,
  PriceAlert,
  UserProfile,
  WalletTransaction,
  WebhookEventRecord,
} from '../../shared/types.ts';
import { formatCurrencyExact } from '../utils/format.ts';

interface AdminStats {
  users: number;
  bookings: number;
  activeBookings: number;
  cancelledBookings: number;
  grossRevenue: number;
  walletLiability: number;
  rewardsIssued: number;
  paymentIntents: number;
  webhooks: number;
  newsletterSubscribers: number;
  reviews: number;
  priceAlerts: number;
}

interface OverviewData {
  stats: AdminStats;
  users: UserProfile[];
  bookings: BookingRecord[];
  paymentIntents: PaymentIntentRecord[];
  webhooks: WebhookEventRecord[];
  newsletterSubscribers: NewsletterSubscriberRecord[];
  reviews: CustomerReview[];
  priceAlerts: PriceAlert[];
  walletTransactions: WalletTransaction[];
  settings: PlatformSettings;
  integrations: { stripeConfigured: boolean };
  generatedAt: string;
}

type TabId =
  | 'overview'
  | 'bookings'
  | 'customers'
  | 'payments'
  | 'webhooks'
  | 'newsletter'
  | 'reviews'
  | 'alerts'
  | 'wallet'
  | 'settings';

const TABS: { id: TabId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'bookings', label: 'Bookings' },
  { id: 'customers', label: 'CRM / Customers' },
  { id: 'payments', label: 'Payments' },
  { id: 'webhooks', label: 'Webhooks' },
  { id: 'newsletter', label: 'Newsletter' },
  { id: 'reviews', label: 'Reviews' },
  { id: 'alerts', label: 'Price Alerts' },
  { id: 'wallet', label: 'Wallet' },
  { id: 'settings', label: 'Settings' },
];

const PAYMENT_STATUS_STYLES: Record<PaymentIntentRecord['status'], string> = {
  succeeded: 'bg-emerald-100 text-emerald-800',
  requires_payment_method: 'bg-amber-100 text-amber-800',
  requires_action: 'bg-blue-100 text-blue-800',
  refunded: 'bg-slate-200 text-slate-700',
  failed: 'bg-red-100 text-red-700',
};

function accountActivity(user: UserProfile): { label: string; className: string } {
  const last = user.lastSeenAt || user.lastLoginAt || user.createdAt;
  const days = (Date.now() - new Date(last).getTime()) / 86_400_000;
  if ((user.loginCount || 0) <= 1 && days < 7) {
    return { label: 'New', className: 'bg-blue-100 text-blue-800' };
  }
  if (days <= 30) return { label: 'Active', className: 'bg-emerald-100 text-emerald-800' };
  if (days <= 90) return { label: 'Dormant', className: 'bg-amber-100 text-amber-800' };
  return { label: 'Inactive', className: 'bg-slate-200 text-slate-700' };
}

function bookingBelongsTo(b: BookingRecord, user: UserProfile): boolean {
  if (b.userId && b.userId === user.id) return true;
  return b.passengers.some((p) => p.email.toLowerCase() === user.email.toLowerCase());
}

const STATUS_STYLES: Record<BookingRecord['status'], string> = {
  CONFIRMED: 'bg-emerald-100 text-emerald-800',
  CHECKED_IN: 'bg-blue-100 text-blue-800',
  CANCELLED: 'bg-amber-100 text-amber-800',
  REFUNDED: 'bg-slate-200 text-slate-700',
};

function fmtDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function StatusBadge({ status }: { status: BookingRecord['status'] }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_STYLES[status]}`}
    >
      {status.replace('_', ' ')}
    </span>
  );
}

function Th({ children, className = '' }: { children?: ReactNode; className?: string }) {
  return (
    <th
      className={`text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 px-3 py-2.5 whitespace-nowrap ${className}`}
    >
      {children}
    </th>
  );
}

function Td({ children, className = '' }: { children?: ReactNode; className?: string }) {
  return <td className={`px-3 py-2.5 align-middle text-slate-700 ${className}`}>{children}</td>;
}

interface AdminDashboardProps {
  token: string;
  onLogout: () => void;
}

export function AdminDashboard({ token, onLogout }: AdminDashboardProps) {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>('overview');
  const [query, setQuery] = useState('');
  const [actionId, setActionId] = useState<string | null>(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [savingGateway, setSavingGateway] = useState<PaymentGateway | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/john/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      const json = (await res.json().catch(() => ({}))) as OverviewData & { error?: string };
      if (!res.ok) {
        throw new Error(json.error || 'Failed to load admin data.');
      }
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin data.');
    } finally {
      setLoading(false);
    }
  }, [token, onLogout]);

  useEffect(() => {
    void load();
  }, [load]);

  const runAction = async (key: string, url: string, method: 'POST' | 'DELETE', confirmText: string) => {
    if (!window.confirm(confirmText)) return;
    setActionId(key);
    setError(null);
    try {
      const res = await fetch(url, {
        method,
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(json.error || 'Action failed.');
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setActionId(null);
    }
  };

  const saveGateway = async (gateway: PaymentGateway) => {
    setSavingGateway(gateway);
    setError(null);
    try {
      const res = await fetch('/api/john/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ paymentGateway: gateway }),
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(json.error || 'Failed to update payment gateway.');
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update payment gateway.');
    } finally {
      setSavingGateway(null);
    }
  };

  const q = query.trim().toLowerCase();
  const matches = (item: unknown) => (q ? JSON.stringify(item).toLowerCase().includes(q) : true);

  const bookings = useMemo(() => (data?.bookings ?? []).filter(matches), [data, q]);
  const users = useMemo(() => (data?.users ?? []).filter(matches), [data, q]);
  const payments = useMemo(() => (data?.paymentIntents ?? []).filter(matches), [data, q]);
  const webhooks = useMemo(() => (data?.webhooks ?? []).filter(matches), [data, q]);
  const newsletter = useMemo(() => (data?.newsletterSubscribers ?? []).filter(matches), [data, q]);
  const reviews = useMemo(() => (data?.reviews ?? []).filter(matches), [data, q]);
  const alerts = useMemo(() => (data?.priceAlerts ?? []).filter(matches), [data, q]);
  const wallet = useMemo(() => (data?.walletTransactions ?? []).filter(matches), [data, q]);

  const selectedCustomer = useMemo(
    () => (data?.users ?? []).find((u) => u.id === selectedCustomerId) ?? null,
    [data, selectedCustomerId],
  );

  const stats = data?.stats;

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="bg-slate-950 text-white sticky top-0 z-30">
        <div className="max-w-[1400px] mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="text-lg font-bold tracking-tight font-display">Wayfare</span>
            <span className="text-[11px] font-semibold uppercase tracking-widest text-blue-300 border border-blue-300/40 rounded-full px-2 py-0.5">
              Admin Console
            </span>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="rounded-lg border border-white/20 px-3 py-1.5 font-medium text-white/90 hover:bg-white/10 disabled:opacity-50 transition-colors"
            >
              {loading ? 'Refreshing…' : 'Refresh'}
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="rounded-lg bg-red-600 hover:bg-red-700 px-3 py-1.5 font-semibold text-white transition-colors"
            >
              Lock
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1400px] mx-auto px-6 py-8">
        {error && (
          <div className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <section className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <StatCard label="Gross revenue" value={stats ? formatCurrencyExact(stats.grossRevenue) : '—'} accent="text-emerald-600" />
          <StatCard label="Bookings" value={stats ? String(stats.bookings) : '—'} hint={stats ? `${stats.activeBookings} active` : undefined} />
          <StatCard label="Registered users" value={stats ? String(stats.users) : '—'} />
          <StatCard label="Wallet liability" value={stats ? formatCurrencyExact(stats.walletLiability) : '—'} accent="text-blue-700" />
        </section>

        <div className="flex flex-wrap items-center gap-2 mb-4">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setQuery('');
              }}
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                tab === item.id
                  ? 'bg-slate-950 text-white'
                  : 'bg-white text-slate-600 hover:bg-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search…"
            className="ml-auto w-56 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none"
          />
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          {loading && !data ? (
            <div className="p-12 text-center text-sm text-slate-500">Loading dashboard…</div>
          ) : !data ? (
            <div className="p-12 text-center text-sm text-slate-500">No data available.</div>
          ) : tab === 'overview' ? (
            <div className="p-6 space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <MiniStat label="Payment intents" value={data.stats.paymentIntents} />
                <MiniStat label="Webhook events" value={data.stats.webhooks} />
                <MiniStat label="Newsletter subs" value={data.stats.newsletterSubscribers} />
                <MiniStat label="Rewards issued" value={formatCurrencyExact(data.stats.rewardsIssued)} />
              </div>
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500 mb-3">
                  Recent bookings
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 border-y border-slate-200">
                      <tr>
                        <Th>PNR</Th>
                        <Th>Passenger</Th>
                        <Th>Route</Th>
                        <Th>Status</Th>
                        <Th>Amount</Th>
                        <Th>Created</Th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.bookings.slice(0, 8).map((b) => (
                        <tr key={b.pnr} className="hover:bg-slate-50">
                          <Td className="font-mono">{b.pnr}</Td>
                          <Td>{b.passengers[0]?.firstName} {b.passengers[0]?.lastName}</Td>
                          <Td className="font-mono">{b.outboundFlight.origin.code} → {b.outboundFlight.destination.code}</Td>
                          <Td><StatusBadge status={b.status} /></Td>
                          <Td className="font-mono">{formatCurrencyExact(b.amountChargedToCard)}</Td>
                          <Td>{fmtDateTime(b.createdAt)}</Td>
                        </tr>
                      ))}
                      {data.bookings.length === 0 && (
                        <tr><Td className="text-slate-500 py-8 text-center" >No bookings yet.</Td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
              <p className="text-xs text-slate-400">Snapshot generated {fmtDateTime(data.generatedAt)}</p>
            </div>
          ) : tab === 'settings' ? (
            <div className="p-6 space-y-8">
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500 mb-1">
                  Payment gateway
                </h2>
                <p className="text-sm text-slate-500 mb-4">
                  Choose which provider processes card charges at checkout. Wayfare Pay is the
                  built-in simulated gateway; Stripe requires a server secret key.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {(['wayfare_pay', 'stripe'] as PaymentGateway[]).map((gateway) => {
                    const active = data.settings.paymentGateway === gateway;
                    const disabled =
                      gateway === 'stripe' && !data.integrations.stripeConfigured;
                    return (
                      <button
                        key={gateway}
                        type="button"
                        disabled={active || savingGateway !== null}
                        onClick={() => void saveGateway(gateway)}
                        className={`text-left rounded-xl border-2 px-5 py-4 transition-colors ${
                          active
                            ? 'border-blue-600 bg-blue-50'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        } ${disabled ? 'opacity-60' : ''}`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900">
                            {gateway === 'wayfare_pay' ? 'Wayfare Pay' : 'Stripe'}
                          </span>
                          {active && (
                            <span className="text-[11px] font-bold uppercase tracking-wide text-blue-700">
                              Active
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-1">
                          {gateway === 'wayfare_pay'
                            ? 'Built-in gateway · no external keys needed'
                            : data.integrations.stripeConfigured
                              ? 'Live Stripe payment intents'
                              : 'Not configured — add STRIPE_SECRET_KEY in environment'}
                        </p>
                        {savingGateway === gateway && (
                          <p className="text-xs text-blue-700 mt-2">Saving…</p>
                        )}
                      </button>
                    );
                  })}
                </div>
                {data.settings.paymentGateway === 'stripe' && !data.integrations.stripeConfigured && (
                  <p className="mt-3 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                    Stripe is selected but no secret key is configured. Checkout will fall back to
                    Wayfare Pay until a valid key is added.
                  </p>
                )}
              </div>
              <p className="text-xs text-slate-400">
                Last updated {fmtDateTime(data.settings.updatedAt)}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              {tab === 'bookings' && (
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <Th>PNR</Th><Th>Passenger</Th><Th>Route</Th><Th>Trip</Th><Th>Status</Th>
                      <Th>Fare</Th><Th>Card</Th><Th>Wallet</Th><Th>Created</Th><Th>Actions</Th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bookings.map((b) => {
                      const busy = actionId === b.pnr;
                      return (
                        <tr key={b.pnr} className="hover:bg-slate-50">
                          <Td className="font-mono font-medium text-slate-900">{b.pnr}</Td>
                          <Td>
                            <div>{b.passengers[0]?.firstName} {b.passengers[0]?.lastName}</div>
                            <div className="text-xs text-slate-400">{b.passengers[0]?.email}</div>
                          </Td>
                          <Td className="font-mono">{b.outboundFlight.origin.code} → {b.outboundFlight.destination.code}</Td>
                          <Td>{b.tripType === 'round-trip' ? 'Round' : 'One-way'}</Td>
                          <Td><StatusBadge status={b.status} /></Td>
                          <Td>{b.fareName}</Td>
                          <Td className="font-mono">{formatCurrencyExact(b.amountChargedToCard)}</Td>
                          <Td className="font-mono">{formatCurrencyExact(b.walletApplied)}</Td>
                          <Td>{fmtDateTime(b.createdAt)}</Td>
                          <Td>
                            <div className="flex gap-2">
                              {b.status === 'CONFIRMED' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void runAction(b.pnr, `/api/john/bookings/${b.pnr}/checkin`, 'POST', `Check in booking ${b.pnr}?`)}
                                  className="rounded-md bg-blue-700 hover:bg-blue-800 px-2 py-1 text-xs font-semibold text-white disabled:opacity-50"
                                >
                                  Check in
                                </button>
                              )}
                              {(b.status === 'CONFIRMED' || b.status === 'CHECKED_IN') && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void runAction(b.pnr, `/api/john/bookings/${b.pnr}/cancel`, 'POST', `Refund and cancel booking ${b.pnr}?`)}
                                  className="rounded-md bg-red-600 hover:bg-red-700 px-2 py-1 text-xs font-semibold text-white disabled:opacity-50"
                                >
                                  Refund
                                </button>
                              )}
                            </div>
                          </Td>
                        </tr>
                      );
                    })}
                    {bookings.length === 0 && <EmptyRow colSpan={10} />}
                  </tbody>
                </table>
              )}

              {tab === 'customers' && (
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <Th>Customer</Th><Th>Status</Th><Th>Bookings</Th><Th>Total spent</Th>
                      <Th>Wallet</Th><Th>Last visit</Th><Th>Logins</Th><Th>Payment</Th><Th></Th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.map((u) => {
                      const userBookings = data.bookings.filter((b) => bookingBelongsTo(b, u));
                      const spent = userBookings
                        .filter((b) => b.status === 'CONFIRMED' || b.status === 'CHECKED_IN')
                        .reduce((sum, b) => sum + b.amountChargedToCard, 0);
                      const latestPayment = data.paymentIntents
                        .filter((p) => p.userId === u.id)
                        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
                      const activity = accountActivity(u);
                      return (
                        <tr key={u.id} className="hover:bg-slate-50">
                          <Td>
                            <div className="font-medium text-slate-900">{u.fullName}</div>
                            <div className="text-xs text-slate-400">{u.email}</div>
                          </Td>
                          <Td>
                            <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${activity.className}`}>
                              {activity.label}
                            </span>
                          </Td>
                          <Td className="font-mono">{userBookings.length}</Td>
                          <Td className="font-mono">{formatCurrencyExact(spent)}</Td>
                          <Td className="font-mono">{formatCurrencyExact(u.walletBalance)}</Td>
                          <Td>{fmtDateTime(u.lastSeenAt || u.lastLoginAt || u.createdAt)}</Td>
                          <Td className="font-mono">{u.loginCount ?? 0}</Td>
                          <Td>
                            {latestPayment ? (
                              <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${PAYMENT_STATUS_STYLES[latestPayment.status]}`}>
                                {latestPayment.status.replace(/_/g, ' ')}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </Td>
                          <Td>
                            <button
                              type="button"
                              onClick={() => setSelectedCustomerId(u.id)}
                              className="rounded-md border border-slate-300 hover:bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700"
                            >
                              Open
                            </button>
                          </Td>
                        </tr>
                      );
                    })}
                    {users.length === 0 && <EmptyRow colSpan={9} />}
                  </tbody>
                </table>
              )}

              {tab === 'payments' && (
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr><Th>Intent</Th><Th>Status</Th><Th>Amount</Th><Th>Card</Th><Th>Provider</Th><Th>PNR</Th><Th>Created</Th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payments.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <Td className="font-mono text-xs">{p.id}</Td>
                        <Td>{p.status}</Td>
                        <Td className="font-mono">{formatCurrencyExact(p.amount)}</Td>
                        <Td>{p.cardBrand ? `${p.cardBrand} ·· ${p.cardLast4}` : '—'}</Td>
                        <Td>{p.provider}</Td>
                        <Td className="font-mono">{p.pnr || '—'}</Td>
                        <Td>{fmtDateTime(p.createdAt)}</Td>
                      </tr>
                    ))}
                    {payments.length === 0 && <EmptyRow colSpan={7} />}
                  </tbody>
                </table>
              )}

              {tab === 'webhooks' && (
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr><Th>Event</Th><Th>Type</Th><Th>Signature</Th><Th>Created</Th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {webhooks.map((w) => (
                      <tr key={w.id} className="hover:bg-slate-50">
                        <Td className="font-mono text-xs">{w.id}</Td>
                        <Td className="font-medium text-slate-900">{w.type}</Td>
                        <Td className="font-mono text-xs text-slate-500">{w.signature.slice(0, 18)}…</Td>
                        <Td>{fmtDateTime(w.createdAt)}</Td>
                      </tr>
                    ))}
                    {webhooks.length === 0 && <EmptyRow colSpan={4} />}
                  </tbody>
                </table>
              )}

              {tab === 'newsletter' && (
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr><Th>Email</Th><Th>Deals</Th><Th>Updates</Th><Th>Sheets</Th><Th>Joined</Th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {newsletter.map((n) => (
                      <tr key={n.id} className="hover:bg-slate-50">
                        <Td className="font-medium text-slate-900">{n.email}</Td>
                        <Td>{n.dealsAlert ? 'Yes' : 'No'}</Td>
                        <Td>{n.travelUpdates ? 'Yes' : 'No'}</Td>
                        <Td>{n.googleSheetSynced ? 'Synced' : '—'}</Td>
                        <Td>{fmtDateTime(n.createdAt)}</Td>
                      </tr>
                    ))}
                    {newsletter.length === 0 && <EmptyRow colSpan={5} />}
                  </tbody>
                </table>
              )}

              {tab === 'reviews' && (
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr><Th>Author</Th><Th>Route</Th><Th>Rating</Th><Th>Headline</Th><Th>Created</Th><Th>Actions</Th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {reviews.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <Td className="font-medium text-slate-900">{r.authorName}<div className="text-xs text-slate-400">{r.city}</div></Td>
                        <Td>{r.route}</Td>
                        <Td>{'★'.repeat(r.rating)}<span className="text-slate-300">{'★'.repeat(5 - r.rating)}</span></Td>
                        <Td className="max-w-[320px] truncate">{r.headline}</Td>
                        <Td>{fmtDateTime(r.createdAt)}</Td>
                        <Td>
                          <button
                            type="button"
                            disabled={actionId === r.id}
                            onClick={() => void runAction(r.id, `/api/john/reviews/${r.id}`, 'DELETE', 'Delete this review?')}
                            className="rounded-md bg-red-600 hover:bg-red-700 px-2 py-1 text-xs font-semibold text-white disabled:opacity-50"
                          >
                            Delete
                          </button>
                        </Td>
                      </tr>
                    ))}
                    {reviews.length === 0 && <EmptyRow colSpan={6} />}
                  </tbody>
                </table>
              )}

              {tab === 'alerts' && (
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr><Th>Route</Th><Th>Target</Th><Th>Current</Th><Th>User</Th><Th>Created</Th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {alerts.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50">
                        <Td className="font-mono">{a.originCode} → {a.destinationCode}</Td>
                        <Td className="font-mono">{formatCurrencyExact(a.targetPrice)}</Td>
                        <Td className="font-mono">{formatCurrencyExact(a.currentLowestPrice)}</Td>
                        <Td className="font-mono text-xs">{a.userId}</Td>
                        <Td>{fmtDateTime(a.createdAt)}</Td>
                      </tr>
                    ))}
                    {alerts.length === 0 && <EmptyRow colSpan={5} />}
                  </tbody>
                </table>
              )}

              {tab === 'wallet' && (
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr><Th>User</Th><Th>Type</Th><Th>Amount</Th><Th>Description</Th><Th>PNR</Th><Th>Created</Th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {wallet.map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50">
                        <Td className="font-mono text-xs">{t.userId}</Td>
                        <Td>{t.type.replace(/_/g, ' ')}</Td>
                        <Td className={`font-mono ${t.amount < 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                          {t.amount < 0 ? '-' : '+'}{formatCurrencyExact(Math.abs(t.amount))}
                        </Td>
                        <Td className="max-w-[320px] truncate">{t.description}</Td>
                        <Td className="font-mono">{t.pnr || '—'}</Td>
                        <Td>{fmtDateTime(t.createdAt)}</Td>
                      </tr>
                    ))}
                    {wallet.length === 0 && <EmptyRow colSpan={6} />}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      </main>

      {selectedCustomer && data && (
        <CustomerModal
          user={selectedCustomer}
          bookings={data.bookings.filter((b) => bookingBelongsTo(b, selectedCustomer))}
          payments={data.paymentIntents.filter((p) => p.userId === selectedCustomer.id)}
          wallet={data.walletTransactions.filter((t) => t.userId === selectedCustomer.id)}
          onClose={() => setSelectedCustomerId(null)}
        />
      )}
    </div>
  );
}

function CustomerModal({
  user,
  bookings,
  payments,
  wallet,
  onClose,
}: {
  user: UserProfile;
  bookings: BookingRecord[];
  payments: PaymentIntentRecord[];
  wallet: WalletTransaction[];
  onClose: () => void;
}) {
  const activity = accountActivity(user);
  const activeBookings = bookings.filter(
    (b) => b.status === 'CONFIRMED' || b.status === 'CHECKED_IN',
  );
  const totalSpent = activeBookings.reduce((sum, b) => sum + b.amountChargedToCard, 0);
  const sortedPayments = [...payments].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  const latestPayment = sortedPayments[0];
  const failedPayments = payments.filter((p) => p.status === 'failed').length;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-start justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl my-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-slate-900 font-display">{user.fullName}</h2>
              <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${activity.className}`}>
                {activity.label}
              </span>
            </div>
            <p className="text-sm text-slate-500">{user.email}{user.phone ? ` · ${user.phone}` : ''}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 hover:bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-700"
          >
            Close
          </button>
        </div>

        <div className="px-6 py-5 space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <MiniStat label="Total spent" value={formatCurrencyExact(totalSpent)} />
            <MiniStat label="Bookings" value={`${activeBookings.length}/${bookings.length}`} />
            <MiniStat label="Wallet" value={formatCurrencyExact(user.walletBalance)} />
            <MiniStat label="Rewards" value={formatCurrencyExact(user.totalRewardsEarned)} />
            <MiniStat label="Last visit" value={fmtDateTime(user.lastSeenAt || user.lastLoginAt || user.createdAt)} />
            <MiniStat label="Logins" value={user.loginCount ?? 0} />
            <MiniStat label="Member since" value={fmtDateTime(user.createdAt)} />
            <MiniStat label="Failed payments" value={failedPayments} />
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-bold uppercase tracking-wide text-slate-500">
                Payment status
              </h3>
              {latestPayment ? (
                <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${PAYMENT_STATUS_STYLES[latestPayment.status]}`}>
                  Latest: {latestPayment.status.replace(/_/g, ' ')}
                </span>
              ) : (
                <span className="text-xs text-slate-400">No payments yet</span>
              )}
            </div>
            <div className="rounded-lg border border-slate-200 divide-y divide-slate-100 max-h-56 overflow-y-auto">
              {sortedPayments.length === 0 && (
                <p className="px-3 py-6 text-center text-sm text-slate-500">No payment intents.</p>
              )}
              {sortedPayments.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <div className="font-mono text-xs text-slate-500">{p.id}</div>
                    <div className="text-xs text-slate-400">
                      {p.cardBrand ? `${p.cardBrand} ·· ${p.cardLast4}` : 'No card'} · {fmtDateTime(p.createdAt)}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-slate-700">{formatCurrencyExact(p.amount)}</span>
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${PAYMENT_STATUS_STYLES[p.status]}`}>
                      {p.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-sm font-bold uppercase tracking-wide text-slate-500 mb-2">Bookings</h3>
            <div className="rounded-lg border border-slate-200 divide-y divide-slate-100 max-h-56 overflow-y-auto">
              {bookings.length === 0 && (
                <p className="px-3 py-6 text-center text-sm text-slate-500">No bookings.</p>
              )}
              {bookings.map((b) => (
                <div key={b.pnr} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <div>
                    <div className="font-mono font-medium text-slate-900">{b.pnr}</div>
                    <div className="text-xs text-slate-400">
                      {b.outboundFlight.origin.code} → {b.outboundFlight.destination.code} · {fmtDateTime(b.createdAt)}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-slate-700">{formatCurrencyExact(b.amountChargedToCard)}</span>
                    <StatusBadge status={b.status} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-sm font-bold uppercase tracking-wide text-slate-500 mb-2">
              Wallet activity
            </h3>
            <div className="rounded-lg border border-slate-200 divide-y divide-slate-100 max-h-48 overflow-y-auto">
              {wallet.length === 0 && (
                <p className="px-3 py-6 text-center text-sm text-slate-500">No wallet transactions.</p>
              )}
              {wallet.map((t) => (
                <div key={t.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <div className="truncate text-slate-700">{t.description}</div>
                    <div className="text-xs text-slate-400">{t.type.replace(/_/g, ' ')} · {fmtDateTime(t.createdAt)}</div>
                  </div>
                  <span className={`font-mono shrink-0 ${t.amount < 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                    {t.amount < 0 ? '-' : '+'}{formatCurrencyExact(Math.abs(t.amount))}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
  accent = 'text-slate-900',
}: {
  label: string;
  value: string;
  hint?: string;
  accent?: string;
}) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm px-5 py-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-bold font-display tabular-nums ${accent}`}>{value}</p>
      {hint && <p className="text-xs text-slate-400 mt-0.5">{hint}</p>}
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg bg-slate-50 border border-slate-200 px-4 py-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">{value}</p>
    </div>
  );
}

function EmptyRow({ colSpan }: { colSpan: number }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-3 py-10 text-center text-sm text-slate-500">
        No records found.
      </td>
    </tr>
  );
}
