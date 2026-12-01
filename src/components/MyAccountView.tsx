import React, { useEffect, useState } from 'react';
import { ArrowRight, Bell, LogOut, Plus, Trash2, Wallet } from 'lucide-react';
import type {
  BookingRecord,
  PriceAlert,
  UserProfile,
  WalletTransaction,
} from '../../shared/types.ts';
import { formatCardNumberDisplay, formatCurrencyExact } from '../utils/format.ts';

interface MyAccountViewProps {
  authToken: string | null;
  currentUser: UserProfile | null;
  onRequireAuth: (mode: 'login' | 'signup') => void;
  onUserUpdated: (user: UserProfile) => void;
  onSignOut: () => void;
  onOpenBooking: (booking: BookingRecord) => void;
  onOpenTerms: () => void;
}

export const MyAccountView: React.FC<MyAccountViewProps> = ({
  authToken,
  currentUser,
  onRequireAuth,
  onUserUpdated,
  onSignOut,
  onOpenBooking,
  onOpenTerms,
}) => {
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [priceAlerts, setPriceAlerts] = useState<PriceAlert[]>([]);
  const [loading, setLoading] = useState(false);

  // Top-up wallet form
  const [showTopUp, setShowTopUp] = useState(false);
  const [topUpAmount, setTopUpAmount] = useState('100');
  const [cardNumber, setCardNumber] = useState('');
  const [expMonth, setExpMonth] = useState('12');
  const [expYear, setExpYear] = useState('29');
  const [cvc, setCvc] = useState('');
  const [billingZip, setBillingZip] = useState('');
  const [topUpBusy, setTopUpBusy] = useState(false);
  const [topUpError, setTopUpError] = useState<string | null>(null);

  // Price Alert form
  const [alertOrigin, setAlertOrigin] = useState('JFK');
  const [alertDest, setAlertDest] = useState('LAX');
  const [alertTarget, setAlertTarget] = useState('220');
  const [alertError, setAlertError] = useState<string | null>(null);

  const loadAccount = async () => {
    if (!authToken) return;
    setLoading(true);
    try {
      const res = await fetch('/api/account', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json();
      if (res.ok) {
        onUserUpdated(json.user);
        setTransactions(json.walletTransactions || []);
        setBookings(json.bookings || []);
        setPriceAlerts(json.priceAlerts || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (authToken) {
      loadAccount();
    }
  }, [authToken]);

  if (!authToken || !currentUser) {
    return (
      <section className="max-w-3xl mx-auto px-6 py-16">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 md:p-10 text-center space-y-4">
          <Wallet className="w-10 h-10 text-blue-700 mx-auto" />
          <h1 className="text-2xl font-bold text-slate-950 font-display">
            Sign in to access My Account &amp; Wayfare Wallet
          </h1>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Create an account or sign in to earn an automatic 2% wallet reward on every ticket booking, manage price alerts, and redeem wallet credits at checkout.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onRequireAuth('login')}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onRequireAuth('signup')}
              className="px-5 py-2.5 text-sm font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              Create Account
            </button>
          </div>
        </div>
      </section>
    );
  }

  const handleTopUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setTopUpError(null);
    setTopUpBusy(true);
    try {
      const res = await fetch('/api/wallet/topup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          amount: Number(topUpAmount),
          cardNumber,
          expMonth,
          expYear,
          cvc,
          billingZip,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Top-up failed.');
      onUserUpdated(json.user);
      setTransactions((prev) => [json.transaction, ...prev]);
      setShowTopUp(false);
      setCardNumber('');
      setCvc('');
    } catch (err) {
      setTopUpError(err instanceof Error ? err.message : 'Unable to add funds.');
    } finally {
      setTopUpBusy(false);
    }
  };

  const handleCreateAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    setAlertError(null);
    try {
      const res = await fetch('/api/price-alerts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          originCode: alertOrigin,
          destinationCode: alertDest,
          targetPrice: Number(alertTarget),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not save alert.');
      setPriceAlerts((prev) => [json.alert, ...prev]);
    } catch (err) {
      setAlertError(err instanceof Error ? err.message : 'Unable to save price alert.');
    }
  };

  const handleDeleteAlert = async (id: string) => {
    const res = await fetch(`/api/price-alerts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.ok) {
      setPriceAlerts((prev) => prev.filter((a) => a.id !== id));
    }
  };

  return (
    <section className="max-w-7xl mx-auto px-6 py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Member Account · {currentUser.email}
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-slate-950 font-display mt-1">
            {currentUser.fullName}
          </h1>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 self-start"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>

      {/* Wallet & Rewards Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-slate-950 text-white rounded-2xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-xs text-slate-300 font-medium">Wayfare Wallet Balance</div>
              <div className="font-mono text-3xl font-bold tabular-nums mt-1">
                {formatCurrencyExact(currentUser.walletBalance)}
              </div>
            </div>
            <Wallet className="w-6 h-6 text-blue-300" />
          </div>

          <div className="pt-4 border-t border-slate-800 flex items-center justify-between text-xs">
            <div>
              <div className="text-slate-400">2% Cashback Earned Lifetime</div>
              <div className="font-mono text-sm font-semibold text-emerald-400 tabular-nums mt-0.5">
                +{formatCurrencyExact(currentUser.totalRewardsEarned)}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowTopUp((v) => !v)}
              className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showTopUp ? 'Close Top-Up' : 'Add Funds'}</span>
            </button>
          </div>

          <div className="text-[11px] text-slate-400 leading-relaxed">
            Every US ticket you book automatically adds 2% of the total booking amount to this wallet.{' '}
            <button type="button" onClick={onOpenTerms} className="underline text-slate-200">
              Reward terms
            </button>
          </div>
        </div>

        {/* Wallet Top-up or Transaction Ledger */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          {showTopUp ? (
            <form onSubmit={handleTopUp} className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-slate-950 font-display">Add Funds to Wallet</h2>
                <button
                  type="button"
                  onClick={() => {
                    setCardNumber('4111 1111 1111 1111');
                    setExpMonth('12');
                    setExpYear('29');
                    setCvc('411');
                    setBillingZip('10001');
                  }}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  Fill Test Visa
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Amount (USD)</label>
                  <input
                    type="number"
                    min={10}
                    max={2500}
                    required
                    value={topUpAmount}
                    onChange={(e) => setTopUpAmount(e.target.value)}
                    className="w-full h-10 px-3 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Card Number</label>
                  <input
                    type="text"
                    required
                    value={cardNumber}
                    onChange={(e) => setCardNumber(formatCardNumberDisplay(e.target.value))}
                    placeholder="4111 1111 1111 1111"
                    className="w-full h-10 px-3 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    maxLength={2}
                    value={expMonth}
                    onChange={(e) => setExpMonth(e.target.value)}
                    placeholder="MM"
                    className="h-10 px-3 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
                  />
                  <input
                    type="text"
                    required
                    maxLength={2}
                    value={expYear}
                    onChange={(e) => setExpYear(e.target.value)}
                    placeholder="YY"
                    className="h-10 px-3 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
                  />
                  <input
                    type="text"
                    required
                    maxLength={4}
                    value={cvc}
                    onChange={(e) => setCvc(e.target.value)}
                    placeholder="CVC"
                    className="h-10 px-3 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <input
                    type="text"
                    required
                    value={billingZip}
                    onChange={(e) => setBillingZip(e.target.value)}
                    placeholder="Billing ZIP (e.g. 10001)"
                    className="w-full h-10 px-3 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              {topUpError && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {topUpError}
                </div>
              )}

              <button
                type="submit"
                disabled={topUpBusy}
                className="px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg"
              >
                {topUpBusy ? 'Processing...' : `Add $${topUpAmount} to Wallet`}
              </button>
            </form>
          ) : (
            <div>
              <h2 className="text-lg font-bold text-slate-950 font-display mb-3">
                Wallet Activity &amp; 2% Rewards
              </h2>
              {loading ? (
                <p className="text-xs text-slate-500">Loading wallet ledger...</p>
              ) : transactions.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">
                  No wallet transactions yet. Book any US flight to earn an automatic 2% reward credit, or add funds above.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                  {transactions.map((tx) => (
                    <div key={tx.id} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 truncate">{tx.description}</div>
                        <div className="text-slate-500 font-mono mt-0.5">
                          {new Date(tx.createdAt).toLocaleDateString()} · {tx.type.replace('_', ' ')}
                        </div>
                      </div>
                      <span
                        className={`font-mono font-bold tabular-nums shrink-0 ${
                          tx.amount >= 0 ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {tx.amount >= 0 ? '+' : ''}
                        {formatCurrencyExact(tx.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Price Alerts & My Bookings */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Saved Price Alerts */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-blue-700" />
            <h2 className="text-lg font-bold text-slate-950 font-display">Fare Price Watch</h2>
          </div>

          <form onSubmit={handleCreateAlert} className="grid grid-cols-3 gap-2">
            <input
              type="text"
              maxLength={3}
              value={alertOrigin}
              onChange={(e) => setAlertOrigin(e.target.value.toUpperCase())}
              placeholder="JFK"
              className="h-9 px-2.5 text-xs font-mono uppercase bg-slate-50 border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              maxLength={3}
              value={alertDest}
              onChange={(e) => setAlertDest(e.target.value.toUpperCase())}
              placeholder="LAX"
              className="h-9 px-2.5 text-xs font-mono uppercase bg-slate-50 border border-slate-200 rounded-lg"
            />
            <input
              type="number"
              min={40}
              value={alertTarget}
              onChange={(e) => setAlertTarget(e.target.value)}
              placeholder="$220"
              className="h-9 px-2.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg"
            />
            <button
              type="submit"
              className="col-span-3 py-2 bg-slate-900 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition-colors"
            >
              Watch Route Target Price
            </button>
          </form>

          {alertError && <p className="text-xs text-red-700">{alertError}</p>}

          <div className="divide-y divide-slate-100">
            {priceAlerts.map((al) => (
              <div key={al.id} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <div className="font-mono font-bold text-slate-950">
                    {al.originCode} to {al.destinationCode}
                  </div>
                  <div className="text-slate-500 mt-0.5 tabular-nums">
                    Target ${al.targetPrice} · Current lowest ${al.currentLowestPrice}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteAlert(al.id)}
                  aria-label="Delete price alert"
                  className="p-1.5 text-slate-400 hover:text-red-700"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Account Bookings */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-slate-950 font-display">
            My Account Bookings ({bookings.length})
          </h2>
          {bookings.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              Bookings made while signed in appear here along with their 2% wallet reward receipts.
            </p>
          ) : (
            <div className="space-y-3">
              {bookings.map((b) => (
                <button
                  key={b.pnr}
                  type="button"
                  onClick={() => onOpenBooking(b)}
                  className="w-full text-left p-4 rounded-xl border border-slate-200 hover:border-blue-700 flex items-center justify-between gap-4 transition-colors"
                >
                  <div>
                    <div className="text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-900">{b.pnr}</span> ·{' '}
                      {b.status.replace('_', ' ')} · {b.outboundFlight.date}
                    </div>
                    <div className="text-sm font-bold text-slate-950 mt-0.5">
                      {b.outboundFlight.origin.code} to {b.outboundFlight.destination.code}
                    </div>
                    {b.rewardEarned > 0 && (
                      <div className="text-xs font-medium text-emerald-700 mt-0.5 tabular-nums">
                        +{formatCurrencyExact(b.rewardEarned)} wallet reward earned
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-sm font-bold text-slate-950 tabular-nums">
                      {formatCurrencyExact(b.breakdown.grandTotal)}
                    </span>
                    <ArrowRight className="w-4 h-4 text-blue-700" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
