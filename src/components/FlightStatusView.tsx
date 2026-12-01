import React, { useEffect, useState } from 'react';
import { Plane, Search } from 'lucide-react';
import type { FlightStatusInfo } from '../../shared/types.ts';
import { formatTime12h } from '../utils/format.ts';

export const FlightStatusView: React.FC = () => {
  const [origin, setOrigin] = useState('JFK');
  const [destination, setDestination] = useState('LAX');
  const [flightNumber, setFlightNumber] = useState('');
  const [flights, setFlights] = useState<FlightStatusInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchStatus = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ origin, destination });
      if (flightNumber.trim()) params.set('flightNumber', flightNumber.trim().toUpperCase());
      const res = await fetch(`/api/flight-status?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Unable to check flight status.');
      setFlights(json.flights || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status check failed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus();
  }, []);

  return (
    <section className="max-w-6xl mx-auto px-6 py-10 space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-950 font-display">
          Live US Flight Status Tracker
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Check real-time departure gates, terminals, baggage carousels, and schedule status across US corridors.
        </p>
      </div>

      <form
        onSubmit={fetchStatus}
        className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-12 gap-4 items-end"
      >
        <div className="sm:col-span-3">
          <label className="block text-xs font-medium text-slate-600 mb-1">Origin Airport</label>
          <input
            type="text"
            maxLength={3}
            value={origin}
            onChange={(e) => setOrigin(e.target.value.toUpperCase())}
            placeholder="JFK"
            className="w-full h-10 px-3 text-sm font-mono uppercase bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
          />
        </div>
        <div className="sm:col-span-3">
          <label className="block text-xs font-medium text-slate-600 mb-1">Destination Airport</label>
          <input
            type="text"
            maxLength={3}
            value={destination}
            onChange={(e) => setDestination(e.target.value.toUpperCase())}
            placeholder="LAX"
            className="w-full h-10 px-3 text-sm font-mono uppercase bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
          />
        </div>
        <div className="sm:col-span-3">
          <label className="block text-xs font-medium text-slate-600 mb-1">Flight # (Optional)</label>
          <input
            type="text"
            value={flightNumber}
            onChange={(e) => setFlightNumber(e.target.value.toUpperCase())}
            placeholder="e.g. DL405"
            className="w-full h-10 px-3 text-sm font-mono uppercase bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
          />
        </div>
        <div className="sm:col-span-3">
          <button
            type="submit"
            disabled={loading}
            className="w-full h-10 px-4 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors"
          >
            <Search className="w-4 h-4" />
            <span>{loading ? 'Checking...' : 'Check Status'}</span>
          </button>
        </div>
      </form>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Flight</th>
                <th className="py-3 px-4">Route</th>
                <th className="py-3 px-4">Departure</th>
                <th className="py-3 px-4">Arrival</th>
                <th className="py-3 px-4">Gate / Terminal</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {flights.map((f, idx) => (
                <tr key={`${f.flightNumber}-${idx}`} className="hover:bg-slate-50/70">
                  <td className="py-3.5 px-4">
                    <div className="font-mono font-bold text-slate-950">{f.flightNumber}</div>
                    <div className="text-xs text-slate-500">{f.airlineName}</div>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="font-mono font-semibold text-slate-900 flex items-center gap-1.5">
                      <span>{f.originCode}</span>
                      <Plane className="w-3.5 h-3.5 text-slate-400" />
                      <span>{f.destinationCode}</span>
                    </div>
                    <div className="text-xs text-slate-500">{f.aircraft}</div>
                  </td>
                  <td className="py-3.5 px-4 font-mono tabular-nums text-slate-900">
                    {formatTime12h(f.scheduledDeparture)}
                  </td>
                  <td className="py-3.5 px-4 font-mono tabular-nums text-slate-900">
                    {formatTime12h(f.scheduledArrival)}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-700">
                    <div className="font-mono font-semibold text-slate-900">Gate {f.gate}</div>
                    <div>{f.terminal} · {f.baggageClaim}</div>
                  </td>
                  <td className="py-3.5 px-4">
                    <span
                      className={`text-xs font-semibold ${
                        f.status === 'Delayed 15m'
                          ? 'text-amber-700'
                          : f.status === 'Boarding'
                            ? 'text-blue-700'
                            : 'text-emerald-700'
                      }`}
                    >
                      {f.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};
