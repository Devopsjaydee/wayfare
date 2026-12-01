import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, ChevronDown, ChevronUp, Plane, SlidersHorizontal } from 'lucide-react';
import type { FareOption, FareTierId, FlightOffer } from '../../shared/types.ts';
import { formatCurrency, formatDuration, formatTime12h } from '../utils/format.ts';

type SortOption = 'best' | 'cheapest' | 'fastest';

interface FlightResultsProps {
  title: string;
  subtitle: string;
  offers: FlightOffer[];
  passengers: number;
  selectedFlightId?: string;
  selectedFareId?: FareTierId;
  onSelectOffer: (offer: FlightOffer, fare: FareOption) => void;
}

export const FlightResults: React.FC<FlightResultsProps> = ({
  title,
  subtitle,
  offers,
  passengers,
  selectedFlightId,
  selectedFareId,
  onSelectOffer,
}) => {
  const [sortBy, setSortBy] = useState<SortOption>('best');
  const [stopsFilter, setStopsFilter] = useState<'all' | 'nonstop' | '1stop'>('all');
  const [selectedAirlines, setSelectedAirlines] = useState<string[]>([]);
  const [expandedFlightId, setExpandedFlightId] = useState<string | null>(null);

  const availableAirlines = useMemo(() => {
    const map = new Map<string, string>();
    for (const o of offers) {
      const al = o.segments[0].airline;
      map.set(al.code, al.name);
    }
    return Array.from(map.entries()).map(([code, name]) => ({ code, name }));
  }, [offers]);

  const filteredOffers = useMemo(() => {
    const list = offers.filter((o) => {
      if (stopsFilter === 'nonstop' && o.stops !== 0) return false;
      if (stopsFilter === '1stop' && o.stops !== 1) return false;
      if (selectedAirlines.length > 0 && !selectedAirlines.includes(o.segments[0].airline.code)) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'cheapest') return a.lowestPrice - b.lowestPrice;
      if (sortBy === 'fastest') return a.totalDurationMinutes - b.totalDurationMinutes;
      // 'best': balance price + duration + nonstop bonus
      const scoreA = a.lowestPrice + a.totalDurationMinutes * 0.45 + a.stops * 65;
      const scoreB = b.lowestPrice + b.totalDurationMinutes * 0.45 + b.stops * 65;
      return scoreA - scoreB;
    });
  }, [offers, stopsFilter, selectedAirlines, sortBy]);

  const toggleAirline = (code: string) => {
    setSelectedAirlines((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  return (
    <section className="max-w-7xl mx-auto px-6 py-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-950 font-display">{title}</h2>
          <p className="text-sm text-slate-600 mt-1">{subtitle}</p>
        </div>

        <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg self-start">
          {(['best', 'cheapest', 'fastest'] as SortOption[]).map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setSortBy(opt)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md capitalize transition-colors whitespace-nowrap shrink-0 ${
                sortBy === opt
                  ? 'bg-white text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              {opt}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Sidebar Filters */}
        <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-5 space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-950">
              <SlidersHorizontal className="w-4 h-4 text-slate-500" />
              <span>Filter Results</span>
            </div>
            {(stopsFilter !== 'all' || selectedAirlines.length > 0) && (
              <button
                type="button"
                onClick={() => {
                  setStopsFilter('all');
                  setSelectedAirlines([]);
                }}
                className="text-xs font-medium text-blue-700 hover:underline"
              >
                Reset
              </button>
            )}
          </div>

          <div className="border-t border-slate-100 pt-4">
            <h3 className="text-xs font-semibold text-slate-700 mb-3">Stops</h3>
            <div className="space-y-2">
              {[
                { id: 'all', label: 'Any number of stops' },
                { id: 'nonstop', label: 'Nonstop only' },
                { id: '1stop', label: '1 stop connecting' },
              ].map((item) => (
                <label key={item.id} className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="radio"
                    name="stops-filter"
                    checked={stopsFilter === item.id}
                    onChange={() => setStopsFilter(item.id as 'all' | 'nonstop' | '1stop')}
                    className="accent-blue-700"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4">
            <h3 className="text-xs font-semibold text-slate-700 mb-3">US Carriers</h3>
            <div className="space-y-2">
              {availableAirlines.map((al) => (
                <label key={al.code} className="flex items-center justify-between text-sm text-slate-700 cursor-pointer">
                  <span className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={selectedAirlines.includes(al.code)}
                      onChange={() => toggleAirline(al.code)}
                      className="accent-blue-700 rounded"
                    />
                    <span>{al.name}</span>
                  </span>
                  <span className="font-mono text-xs text-slate-500">{al.code}</span>
                </label>
              ))}
            </div>
          </div>
        </aside>

        {/* Flight Rows */}
        <div className="lg:col-span-9 space-y-4">
          {filteredOffers.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <Plane className="w-8 h-8 text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-900">No flights match your current filters</p>
              <p className="text-xs text-slate-500 mt-1">
                Try clearing your airline or nonstop filters to view all available departures.
              </p>
            </div>
          ) : (
            filteredOffers.map((offer) => {
              const firstSeg = offer.segments[0];
              const lastSeg = offer.segments[offer.segments.length - 1];
              const isExpanded = expandedFlightId === offer.id || selectedFlightId === offer.id;
              const isSelected = selectedFlightId === offer.id;

              return (
                <div
                  key={offer.id}
                  className={`bg-white rounded-xl border transition-colors ${
                    isSelected ? 'border-blue-700 ring-1 ring-blue-700/20' : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-5">
                    {/* Airline & Flight Numbers */}
                    <div className="min-w-[170px]">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-blue-700">
                          {firstSeg.airline.code}
                        </span>
                        <span className="text-sm font-semibold text-slate-950">
                          {firstSeg.airline.name}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-1 font-mono">
                        {offer.segments.map((s) => s.flightNumber).join(' / ')} · {firstSeg.aircraft}
                      </div>
                    </div>

                    {/* Schedule Arc */}
                    <div className="flex-1 flex items-center gap-4 max-w-md">
                      <div>
                        <div className="font-mono text-base font-semibold text-slate-950 tabular-nums">
                          {formatTime12h(firstSeg.departureTime)}
                        </div>
                        <div className="text-xs text-slate-500 font-mono">{offer.origin.code}</div>
                      </div>

                      <div className="flex-1 text-center">
                        <div className="text-xs text-slate-500 tabular-nums">
                          {formatDuration(offer.totalDurationMinutes)}
                        </div>
                        <div className="my-1.5 flex items-center gap-1">
                          <div className="h-px flex-1 bg-slate-300" />
                          <Plane className="w-3.5 h-3.5 text-slate-400" />
                          <div className="h-px flex-1 bg-slate-300" />
                        </div>
                        <div className="text-xs font-medium text-slate-600">
                          {offer.stops === 0
                            ? 'Nonstop'
                            : `1 stop · ${offer.layoverAirport} (${offer.layoverMinutes}m)`}
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="font-mono text-base font-semibold text-slate-950 tabular-nums">
                          {formatTime12h(lastSeg.arrivalTime)}
                          {lastSeg.dayOffset > 0 && (
                            <sup className="text-[10px] text-slate-500 ml-0.5">+{lastSeg.dayOffset}d</sup>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 font-mono">{offer.destination.code}</div>
                      </div>
                    </div>

                    {/* Price & Expand */}
                    <div className="flex md:flex-col items-center md:items-end justify-between gap-2 pt-3 md:pt-0 border-t md:border-t-0 border-slate-100 shrink-0">
                      <div className="text-left md:text-right">
                        <div className="font-mono text-xl font-bold text-slate-950 tabular-nums">
                          {formatCurrency(offer.lowestPrice)}
                        </div>
                        <div className="text-xs text-slate-500">
                          per traveler · {offer.seatsRemaining} seats left
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedFlightId(isExpanded && !isSelected ? null : offer.id)
                        }
                        className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      >
                        <span>{isExpanded ? 'Hide Fares' : 'Select Fare'}</span>
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  {/* Expanded Fare Options */}
                  {isExpanded && (
                    <div className="border-t border-slate-100 bg-slate-50/70 p-5 rounded-b-xl">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs text-slate-600">
                        <span>
                          {firstSeg.terminalOrigin} departure · {offer.co2Kg} kg CO2e estimate · {firstSeg.airline.onTimeRate}% on-time rate
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        {offer.fares.map((fare) => {
                          const chosen = isSelected && selectedFareId === fare.id;
                          return (
                            <div
                              key={fare.id}
                              className={`bg-white rounded-xl border p-4 flex flex-col justify-between ${
                                chosen ? 'border-blue-700 ring-1 ring-blue-700/20' : 'border-slate-200'
                              }`}
                            >
                              <div>
                                <div className="flex items-baseline justify-between gap-2">
                                  <h4 className="text-sm font-bold text-slate-950 font-display">
                                    {fare.name}
                                  </h4>
                                  <span className="font-mono text-base font-bold text-slate-950 tabular-nums">
                                    {formatCurrency(fare.pricePerPassenger * passengers)}
                                  </span>
                                </div>
                                <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                                  {formatCurrency(fare.pricePerPassenger)} each · +{fare.milesEarned.toLocaleString()} miles
                                </div>

                                <ul className="mt-3 space-y-1.5 text-xs text-slate-700">
                                  <li className="flex items-center gap-1.5">
                                    <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                                    <span>Carry-on &amp; personal item included</span>
                                  </li>
                                  <li className="flex items-center gap-1.5">
                                    <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                                    <span>
                                      {fare.seatSelectionIncluded
                                        ? 'Standard seat selection included'
                                        : 'Paid seat selection or auto-assign'}
                                    </span>
                                  </li>
                                  <li className="flex items-center gap-1.5">
                                    <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                                    <span>
                                      {fare.checkedBagsIncluded > 0
                                        ? `${fare.checkedBagsIncluded} checked bags included`
                                        : 'Checked bag $35/direction'}
                                    </span>
                                  </li>
                                  <li className="flex items-center gap-1.5">
                                    <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                                    <span>
                                      {fare.refundable
                                        ? '100% refundable to original card'
                                        : fare.changeFeeWaived
                                          ? 'No change fees (eCredit)'
                                          : 'Non-refundable basic ticket'}
                                    </span>
                                  </li>
                                </ul>
                              </div>

                              <button
                                type="button"
                                onClick={() => onSelectOffer(offer, fare)}
                                className={`mt-4 w-full py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                                  chosen
                                    ? 'bg-emerald-700 text-white'
                                    : 'bg-slate-900 hover:bg-blue-700 text-white'
                                }`}
                              >
                                <span>{chosen ? 'Selected' : `Choose ${fare.name}`}</span>
                                {!chosen && <ArrowRight className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
};
