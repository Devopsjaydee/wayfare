import React, { useEffect, useState } from 'react';
import { Play, RefreshCw, Server, Webhook } from 'lucide-react';
import type { WebhookEventRecord } from '../../shared/types.ts';
import { formatCurrencyExact } from '../utils/format.ts';

interface IntentSummary {
  id: string;
  status: string;
  amount: number;
  provider: string;
  cardBrand?: string;
  cardLast4?: string;
  transactionId?: string;
  pnr?: string;
  createdAt: string;
}

const ENDPOINTS = [
  { method: 'GET', path: '/api/airports?q=NYC', desc: 'Search 26 US domestic hub airports & carrier codes' },
  { method: 'GET', path: '/api/flights/search?origin=JFK&destination=LAX&date=2026-12-10', desc: 'Query deterministic schedules, connecting hubs & fares' },
  { method: 'GET', path: '/api/flights/:flightId/seats', desc: 'Fetch real-time aircraft cabin layout & persisted seat locks' },
  { method: 'POST', path: '/api/gateway/quote', desc: 'Server-authoritative US Excise Tax (7.5%), TSA & PFC fee quote' },
  { method: 'POST', path: '/api/gateway/payment-intents', desc: 'Initialize Wayfare Pay or Stripe PaymentIntent' },
  { method: 'POST', path: '/api/gateway/payment-intents/:id/confirm', desc: 'Luhn verify, capture payment, lock seats & issue PNR e-ticket' },
  { method: 'POST', path: '/api/gateway/refunds', desc: 'Refund transaction & release reserved aircraft seats' },
  { method: 'GET', path: '/api/bookings/:pnr', desc: 'Retrieve e-ticket, boarding pass, and transaction receipt' },
];

export const GatewayConsoleView: React.FC = () => {
  const [health, setHealth] = useState<Record<string, unknown> | null>(null);
  const [webhooks, setWebhooks] = useState<WebhookEventRecord[]>([]);
  const [intents, setIntents] = useState<IntentSummary[]>([]);
  const [testOutput, setTestOutput] = useState<string>('');
  const [runningTest, setRunningTest] = useState(false);

  const loadGatewayData = async () => {
    try {
      const [healthRes, hooksRes] = await Promise.all([
        fetch('/api/health').then((r) => r.json()),
        fetch('/api/gateway/webhooks').then((r) => r.json()),
      ]);
      setHealth(healthRes);
      if (Array.isArray(hooksRes.webhooks)) setWebhooks(hooksRes.webhooks);
      if (Array.isArray(hooksRes.recentIntents)) setIntents(hooksRes.recentIntents);
    } catch {
      // keep existing state
    }
  };

  useEffect(() => {
    loadGatewayData();
  }, []);

  const runLiveEndpointTest = async (path: string) => {
    setRunningTest(true);
    try {
      const target = path.includes(':flightId') ? '/api/airports?q=LAX' : path;
      const res = await fetch(target);
      const data = await res.json();
      setTestOutput(JSON.stringify(data, null, 2).slice(0, 1800));
    } catch (err) {
      setTestOutput(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setRunningTest(false);
    }
  };

  return (
    <section className="max-w-7xl mx-auto px-6 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-950 font-display">
            Backend API &amp; Payment Gateway
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Inspect live REST endpoints, server-authoritative tax calculation, PaymentIntents, and HMAC-SHA256 webhook events.
          </p>
        </div>

        <button
          type="button"
          onClick={loadGatewayData}
          className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 self-start"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Ledger</span>
        </button>
      </div>

      {/* Health Row */}
      {health && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-2 md:grid-cols-4 gap-6">
          <div>
            <div className="text-xs text-slate-500">Gateway Service</div>
            <div className="font-mono text-sm font-semibold text-emerald-700 mt-1">
              {String(health.status).toUpperCase()}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Processor Mode</div>
            <div className="font-mono text-sm font-semibold text-slate-950 mt-1">
              {health.stripeConfigured ? 'Stripe Live/Test + Wayfare' : 'Wayfare Pay Gateway'}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Persisted Bookings</div>
            <div className="font-mono text-sm font-semibold text-slate-950 mt-1 tabular-nums">
              {String(health.bookingsCount)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Signed Webhooks</div>
            <div className="font-mono text-sm font-semibold text-slate-950 mt-1 tabular-nums">
              {String(health.webhooksLogged)}
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* REST API Directory */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Server className="w-4 h-4 text-blue-700" />
            <h2 className="text-lg font-bold text-slate-950 font-display">REST API Endpoints</h2>
          </div>

          <div className="divide-y divide-slate-100">
            {ENDPOINTS.map((ep) => (
              <div key={ep.path} className="py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-xs font-semibold text-blue-700 shrink-0">
                      {ep.method}
                    </span>
                    <code className="font-mono text-xs text-slate-900 truncate">{ep.path}</code>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">{ep.desc}</div>
                </div>

                {ep.method === 'GET' && !ep.path.includes(':pnr') && !ep.path.includes(':flightId') && (
                  <button
                    type="button"
                    disabled={runningTest}
                    onClick={() => runLiveEndpointTest(ep.path)}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1 shrink-0"
                  >
                    <Play className="w-3 h-3" />
                    <span>Test</span>
                  </button>
                )}
              </div>
            ))}
          </div>

          {testOutput && (
            <div className="pt-3 border-t border-slate-100">
              <div className="text-xs font-semibold text-slate-700 mb-2">Live Response Preview</div>
              <pre className="bg-slate-950 text-slate-100 p-4 rounded-lg text-[11px] font-mono overflow-x-auto max-h-64">
                {testOutput}
              </pre>
            </div>
          )}
        </div>

        {/* Payment Intents & Signed Webhooks */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-lg font-bold text-slate-950 font-display">Recent PaymentIntents</h2>
            {intents.length === 0 ? (
              <p className="text-xs text-slate-500">
                No payment intents created yet. Complete a flight checkout to inspect live payment captures.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {intents.map((pi) => (
                  <div key={pi.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-mono font-semibold text-slate-900 truncate">{pi.id}</div>
                      <div className="text-slate-500 mt-0.5">
                        {pi.status} {pi.pnr ? `· PNR ${pi.pnr}` : ''} {pi.cardLast4 ? `· ···· ${pi.cardLast4}` : ''}
                      </div>
                    </div>
                    <div className="font-mono font-bold text-slate-950 tabular-nums shrink-0">
                      {formatCurrencyExact(pi.amount)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Webhook className="w-4 h-4 text-blue-700" />
              <h2 className="text-lg font-bold text-slate-950 font-display">Signed Webhook Log</h2>
            </div>

            {webhooks.length === 0 ? (
              <p className="text-xs text-slate-500">
                Webhook events (`payment_intent.created`, `payment_intent.succeeded`, `booking.ticketed`, `charge.refunded`) appear here with HMAC-SHA256 signatures.
              </p>
            ) : (
              <div className="space-y-3 max-h-80 overflow-y-auto">
                {webhooks.slice(0, 8).map((evt) => (
                  <div key={evt.id} className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-blue-700">{evt.type}</span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {new Date(evt.createdAt).toLocaleTimeString()}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 truncate mt-1">
                      Sig: {evt.signature}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
