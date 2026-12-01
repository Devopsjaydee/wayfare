import React, { useEffect, useState } from 'react';
import { ArrowRight, Plane, Search } from 'lucide-react';
import type { BookingRecord } from '../../shared/types.ts';
import { formatCurrencyExact, formatTime12h } from '../utils/format.ts';

interface MyTripsViewProps {
  onOpenBooking: (booking: BookingRecord) => void;
  onStartSearch: () => void;
}

export const MyTripsView: React.FC<MyTripsViewProps> = ({ onOpenBooking, onStartSearch }) => {
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [pnrQuery, setPnrQuery] = useState('');
  const [lastNameQuery, setLastNameQuery] = useState('');
  const [lookupError, setLookupError] = useState<string | null>(null);

  const loadBookings = () => {
    setLoading(true);
    fetch('/api/bookings')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.bookings)) setBookings(data.bookings);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadBookings();
  }, []);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    const cleanPnr = pnrQuery.trim().toUpperCase();
    if (!cleanPnr) {
      setLookupError('Enter your 6-character confirmation code (PNR).');
      return;
    }

    try {
      const qs = lastNameQuery.trim()
        ? `?lastName=${encodeURIComponent(lastNameQuery.trim())}`
        : '';
      const res = await fetch(`/api/bookings/${encodeURIComponent(cleanPnr)}${qs}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Reservation not found.');
      onOpenBooking(json.booking);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Unable to locate reservation.');
    }
  };

  return (
    <section className="max-w-5xl mx-auto px-6 py-10 space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-950 font-display">
          My Trips &amp; Online Check-In
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Retrieve a US domestic itinerary by confirmation code (PNR), download boarding passes, or process a refund.
        </p>
      </div>

      {/* PNR Lookup Form */}
      <form
        onSubmit={handleLookup}
        className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
      >
        <div className="md:col-span-5">
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Confirmation Code (PNR)
          </label>
          <input
            type="text"
            value={pnrQuery}
            onChange={(e) => setPnrQuery(e.target.value.toUpperCase())}
            placeholder="e.g. WF7K9P"
            maxLength={8}
            className="w-full h-11 px-3.5 text-sm font-mono uppercase bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
          />
        </div>

        <div className="md:col-span-4">
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Passenger Last Name (Optional)
          </label>
          <input
            type="text"
            value={lastNameQuery}
            onChange={(e) => setLastNameQuery(e.target.value)}
            placeholder="e.g. Miller"
            className="w-full h-11 px-3.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
          />
        </div>

        <div className="md:col-span-3">
          <button
            type="submit"
            className="w-full h-11 px-4 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors"
          >
            <Search className="w-4 h-4" />
            <span>Find Trip</span>
          </button>
        </div>

        {lookupError && (
          <div className="md:col-span-12 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
            {lookupError}
          </div>
        )}
      </form>

      {/* Persisted Bookings List */}
      <div>
        <h2 className="text-lg font-bold text-slate-950 font-display mb-4">
          Recent Reservations ({bookings.length})
        </h2>

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
            Loading persisted bookings...
          </div>
        ) : bookings.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
            <Plane className="w-8 h-8 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-900">No reservations booked yet</p>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              Search US flights and complete checkout to issue a live e-ticket and boarding pass.
            </p>
            <button
              type="button"
              onClick={onStartSearch}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
            >
              Search US Flights
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {bookings.map((b) => (
              <button
                key={b.pnr}
                type="button"
                onClick={() => onOpenBooking(b)}
                className="w-full text-left bg-white border border-slate-200 hover:border-blue-700 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors"
              >
                <div>
                  <div className="text-xs text-slate-500">
                    PNR <span className="font-mono font-semibold text-slate-900">{b.pnr}</span> ·{' '}
                    <span>{b.status.replace('_', ' ')}</span> ·{' '}
                    <span>{b.outboundFlight.date}</span>
                  </div>
                  <div className="text-base font-bold text-slate-950 font-display mt-1">
                    {b.outboundFlight.origin.city} ({b.outboundFlight.origin.code}) to{' '}
                    {b.outboundFlight.destination.city} ({b.outboundFlight.destination.code})
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {b.passengers.map((p) => `${p.firstName} ${p.lastName}`).join(', ')} ·{' '}
                    {formatTime12h(b.outboundFlight.segments[0].departureTime)} departure
                  </div>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right">
                    <div className="font-mono text-base font-bold text-slate-950 tabular-nums">
                      {formatCurrencyExact(b.breakdown.grandTotal)}
                    </div>
                    <div className="text-xs text-slate-500 font-mono">
                      {b.cardBrand} ···· {b.cardLast4}
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-blue-700" />
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
