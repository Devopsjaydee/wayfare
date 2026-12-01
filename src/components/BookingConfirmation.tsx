import React, { useState } from 'react';
import { CheckCircle2, FileSpreadsheet, MapPin, Plane, Printer, RefreshCw, RotateCcw, Ticket, Wallet } from 'lucide-react';
import type { Airport, BookingRecord } from '../../shared/types.ts';
import { formatCurrencyExact, formatDuration, formatTime12h } from '../utils/format.ts';

function computeGreatCircleMiles(a: Airport, b: Airport): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 3958.8;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

function projectToMapBox(
  lat: number,
  lon: number,
  minLon: number,
  maxLon: number,
  minLat: number,
  maxLat: number,
  width: number,
  height: number
): { x: number; y: number } {
  const padX = 76;
  const padY = 46;
  const usableW = width - padX * 2;
  const usableH = height - padY * 2;
  const xRatio = maxLon === minLon ? 0.5 : (lon - minLon) / (maxLon - minLon);
  const yRatio = maxLat === minLat ? 0.5 : (maxLat - lat) / (maxLat - minLat);
  return {
    x: padX + xRatio * usableW,
    y: padY + yRatio * usableH,
  };
}

interface BookingConfirmationProps {
  booking: BookingRecord;
  onBookingUpdated: (updated: BookingRecord) => void;
  onBookAnother: () => void;
  onExportToSheets?: (booking: BookingRecord) => void;
}

export const BookingConfirmation: React.FC<BookingConfirmationProps> = ({
  booking,
  onBookingUpdated,
  onBookAnother,
  onExportToSheets,
}) => {
  const [busyAction, setBusyAction] = useState<'checkin' | 'refund' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleCheckIn = async () => {
    setActionError(null);
    setBusyAction('checkin');
    try {
      const res = await fetch(`/api/bookings/${encodeURIComponent(booking.pnr)}/checkin`, {
        method: 'POST',
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Check-in failed.');
      onBookingUpdated(json.booking);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Check-in failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRefund = async () => {
    setActionError(null);
    setBusyAction('refund');
    try {
      const res = await fetch('/api/gateway/refunds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pnr: booking.pnr }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Refund failed.');
      onBookingUpdated(json.booking);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Refund failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const isCancelled = booking.status === 'REFUNDED' || booking.status === 'CANCELLED';
  const outFirst = booking.outboundFlight.segments[0];
  const outLast = booking.outboundFlight.segments[booking.outboundFlight.segments.length - 1];

  return (
    <section className="max-w-4xl mx-auto px-6 py-10 space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 md:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-100">
          <div className="flex items-start gap-3">
            <CheckCircle2
              className={`w-6 h-6 shrink-0 mt-0.5 ${
                isCancelled ? 'text-slate-500' : 'text-emerald-700'
              }`}
            />
            <div>
              <div className="text-xs font-medium text-slate-500">
                Status: {booking.status.replace('_', ' ')} · E-Ticket {booking.eTicketNumber}
              </div>
              <h1 className="text-2xl font-bold text-slate-950 font-display mt-0.5">
                {isCancelled
                  ? `Reservation ${booking.pnr} Cancelled & Refunded`
                  : booking.status === 'CHECKED_IN'
                    ? `Checked In — Ready to Board (${booking.pnr})`
                    : `Booking Confirmed (${booking.pnr})`}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!isCancelled && booking.status !== 'CHECKED_IN' && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleCheckIn}
                className="px-4 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg flex items-center gap-1.5 transition-colors"
              >
                <Ticket className="w-3.5 h-3.5" />
                <span>{busyAction === 'checkin' ? 'Checking In...' : 'Online Check-In'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Pass</span>
            </button>

            {onExportToSheets && (
              <button
                type="button"
                onClick={() => onExportToSheets(booking)}
                className="px-4 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg flex items-center gap-1.5 transition-colors"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Sync to Sheets</span>
              </button>
            )}

            {!isCancelled && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleRefund}
                className="px-4 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg flex items-center gap-1.5 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{busyAction === 'refund' ? 'Refunding...' : 'Cancel & Refund'}</span>
              </button>
            )}
          </div>
        </div>

        {booking.rewardEarned > 0 && (
          <div className="mt-5 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-2 font-semibold text-emerald-900">
              <Wallet className="w-4 h-4 text-emerald-700" />
              <span>
                2% Booking Reward Credited: +{formatCurrencyExact(booking.rewardEarned)} added to your Wayfare Wallet
              </span>
            </div>
            <span className="font-mono text-emerald-800">2% Cashback</span>
          </div>
        )}

        {actionError && (
          <div className="mt-4 px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800">
            {actionError}
          </div>
        )}

        <div className="mt-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-8 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="font-mono text-2xl font-bold text-slate-950">
                  {booking.outboundFlight.origin.code}
                </div>
                <div className="text-xs text-slate-500">
                  {booking.outboundFlight.origin.city}, {booking.outboundFlight.origin.state}
                </div>
                <div className="font-mono text-sm font-semibold text-slate-900 mt-1 tabular-nums">
                  {formatTime12h(outFirst.departureTime)}
                </div>
              </div>

              <div className="flex-1 text-center px-3">
                <div className="text-xs text-slate-500 font-mono">
                  {outFirst.flightNumber} · {formatDuration(booking.outboundFlight.totalDurationMinutes)}
                </div>
                <div className="my-2 h-px bg-slate-200" />
                <div className="text-xs text-slate-600">
                  {booking.outboundFlight.date} · {outFirst.terminalOrigin}
                </div>
              </div>

              <div className="text-right">
                <div className="font-mono text-2xl font-bold text-slate-950">
                  {booking.outboundFlight.destination.code}
                </div>
                <div className="text-xs text-slate-500">
                  {booking.outboundFlight.destination.city}, {booking.outboundFlight.destination.state}
                </div>
                <div className="font-mono text-sm font-semibold text-slate-900 mt-1 tabular-nums">
                  {formatTime12h(outLast.arrivalTime)}
                </div>
              </div>
            </div>

            {booking.returnFlight && (
              <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                <span>
                  Return: {booking.returnFlight.origin.code} to {booking.returnFlight.destination.code} on{' '}
                  <span className="font-mono">{booking.returnFlight.date}</span>
                </span>
                <span className="font-mono font-semibold text-slate-900">
                  {booking.returnFlight.segments[0].flightNumber} ·{' '}
                  {formatTime12h(booking.returnFlight.segments[0].departureTime)}
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 pt-4 border-t border-slate-100 text-xs">
              <div>
                <div className="text-slate-500">Confirmation (PNR)</div>
                <div className="font-mono text-sm font-bold text-slate-950 mt-0.5">{booking.pnr}</div>
              </div>
              <div>
                <div className="text-slate-500">Gate / Boarding</div>
                <div className="font-mono text-sm font-semibold text-slate-950 mt-0.5">
                  {booking.gate || 'TBD'} · {booking.boardingGroup || 'Group 3'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Seats</div>
                <div className="font-mono text-sm font-semibold text-slate-950 mt-0.5">
                  {booking.selectedSeatsOutbound.length > 0
                    ? booking.selectedSeatsOutbound.join(', ')
                    : 'Assigned at gate'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Extra Checked Bags</div>
                <div className="font-mono text-sm font-semibold text-slate-950 mt-0.5 tabular-nums">
                  {booking.checkedBagsCount} ({formatCurrencyExact(booking.breakdown.baggageFeesTotal)})
                </div>
              </div>
              <div>
                <div className="text-slate-500">Fare Class</div>
                <div className="text-sm font-semibold text-slate-950 mt-0.5">{booking.fareName}</div>
              </div>
            </div>
          </div>

          <div className="md:col-span-4 bg-slate-50 border border-slate-200 rounded-xl p-4 text-center">
            <div className="text-[11px] font-mono text-slate-500 mb-2">TSA MOBILE BOARDING PASS</div>
            <svg
              viewBox="0 0 120 120"
              className="w-28 h-28 mx-auto bg-white p-2 rounded border border-slate-200"
              aria-label={`Boarding pass code for ${booking.pnr}`}
            >
              {Array.from({ length: 10 }).map((_, r) =>
                Array.from({ length: 10 }).map((__, c) => {
                  const charCode = booking.pnr.charCodeAt((r + c) % booking.pnr.length);
                  const filled = (charCode * (r + 3) + c * 7) % 3 !== 0;
                  return filled ? (
                    <rect
                      key={`${r}-${c}`}
                      x={10 + c * 10}
                      y={10 + r * 10}
                      width="8"
                      height="8"
                      fill="#0F172A"
                    />
                  ) : null;
                })
              )}
            </svg>
            <div className="mt-2 text-xs font-semibold text-slate-900">
              {booking.passengers[0]?.firstName} {booking.passengers[0]?.lastName}
            </div>
            <div className="text-[11px] text-slate-500 font-mono mt-0.5">
              {booking.passengers.length > 1
                ? `+${booking.passengers.length - 1} additional traveler(s)`
                : booking.passengers[0]?.knownTravelerNumber
                  ? 'TSA PreCheck Eligible'
                  : 'Standard Screening'}
            </div>
          </div>
        </div>
      </div>

      {/* Geographic Route Summary Visualization */}
      {(() => {
        const orig = booking.outboundFlight.origin;
        const dest = booking.outboundFlight.destination;
        const distanceMiles = computeGreatCircleMiles(orig, dest);
        const svgW = 720;
        const svgH = 220;

        const minLon = Math.min(orig.lon, dest.lon) - 6;
        const maxLon = Math.max(orig.lon, dest.lon) + 6;
        const minLat = Math.min(orig.lat, dest.lat) - 4;
        const maxLat = Math.max(orig.lat, dest.lat) + 4;

        const p1 = projectToMapBox(orig.lat, orig.lon, minLon, maxLon, minLat, maxLat, svgW, svgH);
        const p2 = projectToMapBox(dest.lat, dest.lon, minLon, maxLon, minLat, maxLat, svgW, svgH);

        const midX = (p1.x + p2.x) / 2;
        const midY = Math.min(p1.y, p2.y) - 44;
        const arcMidX = 0.25 * p1.x + 0.5 * midX + 0.25 * p2.x;
        const arcMidY = 0.25 * p1.y + 0.5 * midY + 0.25 * p2.y;
        const angleDeg = (Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180) / Math.PI;

        return (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-blue-700" />
                <h2 className="text-sm font-bold text-slate-950 font-display">
                  Flight Route Summary Map
                </h2>
              </div>
              <div className="text-xs text-slate-500 font-mono tabular-nums">
                {orig.code} to {dest.code} · {distanceMiles.toLocaleString()} mi ·{' '}
                {booking.outboundFlight.stops === 0
                  ? 'Nonstop'
                  : `1 stop (${booking.outboundFlight.layoverAirport})`}
                {booking.returnFlight ? ' · Round-trip' : ''}
              </div>
            </div>

            <div className="bg-slate-950 p-4">
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="w-full h-48 md:h-56 block"
                role="img"
                aria-label={`Geographic route visualization from ${orig.city} (${orig.code}) to ${dest.city} (${dest.code})`}
              >
                <defs>
                  <linearGradient id="routeArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#60A5FA" />
                    <stop offset="100%" stopColor="#34D399" />
                  </linearGradient>
                </defs>

                {/* Geographic coordinate graticule grid */}
                {[44, 88, 132, 176].map((y) => (
                  <line
                    key={`h-${y}`}
                    x1="24"
                    y1={y}
                    x2={svgW - 24}
                    y2={y}
                    stroke="#1E293B"
                    strokeWidth="1"
                  />
                ))}
                {[120, 240, 360, 480, 600].map((x) => (
                  <line
                    key={`v-${x}`}
                    x1={x}
                    y1="16"
                    x2={x}
                    y2={svgH - 16}
                    stroke="#1E293B"
                    strokeWidth="1"
                  />
                ))}

                {/* Stylized regional landmass backdrop */}
                <path
                  d="M 48 155 Q 160 115 280 142 T 515 128 T 675 152 L 675 198 L 48 198 Z"
                  fill="#0F172A"
                  stroke="#1E293B"
                  strokeWidth="1"
                />

                {/* Return flight faint arc when round-trip */}
                {booking.returnFlight && (
                  <path
                    d={`M ${p2.x} ${p2.y} Q ${midX} ${Math.max(p1.y, p2.y) + 34} ${p1.x} ${p1.y}`}
                    fill="none"
                    stroke="#475569"
                    strokeWidth="1.5"
                    strokeDasharray="4 4"
                  />
                )}

                {/* Outbound great-circle trajectory */}
                <path
                  d={`M ${p1.x} ${p1.y} Q ${midX} ${midY} ${p2.x} ${p2.y}`}
                  fill="none"
                  stroke="url(#routeArcGrad)"
                  strokeWidth="2.5"
                  strokeDasharray="6 4"
                />

                {/* Midpoint aircraft orientation marker */}
                <g transform={`translate(${arcMidX}, ${arcMidY}) rotate(${angleDeg})`}>
                  <circle r="11" fill="#0F172A" stroke="#60A5FA" strokeWidth="1.5" />
                  <path d="M -5 -2 L 5 0 L -5 2 L -3 0 Z" fill="#F8FAFC" />
                </g>

                {/* Origin Node */}
                <circle cx={p1.x} cy={p1.y} r="6" fill="#3B82F6" stroke="#EFF6FF" strokeWidth="2" />
                <text
                  x={p1.x}
                  y={p1.y - 14}
                  textAnchor="middle"
                  fill="#F8FAFC"
                  fontSize="13"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {orig.code}
                </text>
                <text
                  x={p1.x}
                  y={p1.y + 20}
                  textAnchor="middle"
                  fill="#94A3B8"
                  fontSize="10"
                  fontFamily="DM Sans, sans-serif"
                >
                  {orig.city} ({orig.lat.toFixed(1)}°, {orig.lon.toFixed(1)}°)
                </text>

                {/* Destination Node */}
                <circle cx={p2.x} cy={p2.y} r="6" fill="#10B981" stroke="#ECFDF5" strokeWidth="2" />
                <text
                  x={p2.x}
                  y={p2.y - 14}
                  textAnchor="middle"
                  fill="#F8FAFC"
                  fontSize="13"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {dest.code}
                </text>
                <text
                  x={p2.x}
                  y={p2.y + 20}
                  textAnchor="middle"
                  fill="#94A3B8"
                  fontSize="10"
                  fontFamily="DM Sans, sans-serif"
                >
                  {dest.city} ({dest.lat.toFixed(1)}°, {dest.lon.toFixed(1)}°)
                </text>
              </svg>
            </div>

            <div className="px-6 py-3 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
              <span className="flex items-center gap-1.5">
                <Plane className="w-3.5 h-3.5 text-blue-700" />
                <span>
                  {orig.name} to {dest.name}
                </span>
              </span>
              <span className="font-mono text-slate-500">
                Est. CO2: {booking.outboundFlight.co2Kg} kg
              </span>
            </div>
          </div>
        );
      })()}

      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-sm font-bold text-slate-950 font-display">
            Payment Gateway Receipt
          </div>
          <div className="text-xs text-slate-600 font-mono">
            Transaction {booking.transactionId} · {booking.cardBrand}{' '}
            {booking.cardLast4 !== 'WLLT' ? `ending in ${booking.cardLast4}` : ''}
          </div>
          <div className="text-xs text-slate-500">
            PaymentIntent {booking.paymentIntentId} ·{' '}
            {(booking.breakdown.discountAmount || 0) > 0
              ? `${booking.breakdown.discountLabel || 'Discount'} (-${formatCurrencyExact(booking.breakdown.discountAmount || 0)}) · `
              : ''}
            {booking.walletApplied > 0 ? `Wallet used ${formatCurrencyExact(booking.walletApplied)} · ` : ''}
            {isCancelled ? 'Refunded in full' : 'Authorized & captured'}
          </div>
        </div>

        <div className="text-left sm:text-right">
          <div className="text-xs text-slate-500">Total Ticket Value</div>
          <div className="font-mono text-xl font-bold text-slate-950 tabular-nums">
            {formatCurrencyExact(booking.breakdown.grandTotal)}
          </div>
        </div>
      </div>

      <div className="text-center pt-2">
        <button
          type="button"
          onClick={onBookAnother}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-blue-700 hover:text-blue-800"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Book another US flight</span>
        </button>
      </div>
    </section>
  );
};
