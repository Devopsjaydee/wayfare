import React, { useState } from 'react';
import { ArrowLeftRight, Calendar, Plane, Search, Users } from 'lucide-react';
import type { Airport, CabinClass, TripType } from '../../shared/types.ts';
import { AirportInput } from './AirportInput.tsx';

export interface SearchFormValues {
  tripType: TripType;
  originCode: string;
  originLabel: string;
  destinationCode: string;
  destinationLabel: string;
  departDate: string;
  returnDate: string;
  passengers: number;
  cabin: CabinClass;
}

interface FlightSearchHeroProps {
  values: SearchFormValues;
  loading: boolean;
  errorMessage: string | null;
  onChange: (next: SearchFormValues) => void;
  onSubmit: (values: SearchFormValues) => void;
}

export const FlightSearchHero: React.FC<FlightSearchHeroProps> = ({
  values,
  loading,
  errorMessage,
  onChange,
  onSubmit,
}) => {
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const handleSwap = () => {
    onChange({
      ...values,
      originCode: values.destinationCode,
      originLabel: values.destinationLabel,
      destinationCode: values.originCode,
      destinationLabel: values.originLabel,
    });
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(values);
  };

  return (
    <section className="relative bg-slate-950 overflow-visible">
      <div className="relative min-h-[430px] flex flex-col justify-end">
        {/* Background Image with Measured Contrast Scrim */}
        {!heroImgFailed ? (
          <img
            src="/src/assets/images/hero_us_aviation_1795671456691.jpg"
            alt="Commercial jetliner docked at a sunlit US airport terminal gate during golden hour"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-slate-950 to-blue-950 flex items-center justify-end pr-16 opacity-90">
            <Plane className="w-32 h-32 text-blue-400/20" />
          </div>
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/60 to-slate-950/35"
        />

        <div className="relative z-10 max-w-7xl w-full mx-auto px-6 pt-14 pb-10">
          <div className="max-w-2xl mb-8">
            <p className="text-xs font-medium tracking-wide text-blue-200 mb-2">
              US &amp; Worldwide Network · 30% Off First Flight (WAYFARE30) · 20% Off Repeat Travelers
            </p>
            <h1
              className="text-white font-bold tracking-tight leading-[1.1] font-display"
              style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
            >
              Book flights across America and worldwide.
            </h1>
            <p className="mt-3 text-base text-slate-200 max-w-xl leading-relaxed">
              Compare nonstop and connecting fares across US and global carriers, reserve exact cabin seats, and earn 2% Wayfare Wallet rewards on every ticket.
            </p>
          </div>

          {/* Search Form Card */}
          <form
            onSubmit={handleFormSubmit}
            className="bg-white rounded-2xl border border-slate-200 shadow-lg p-5 md:p-6"
          >
            {/* Controls Row: Trip Type & Cabin/Passengers */}
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 mb-4 border-b border-slate-100">
              <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => onChange({ ...values, tripType: 'round-trip' })}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    values.tripType === 'round-trip'
                      ? 'bg-white text-slate-950 shadow-sm'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  Round-trip
                </button>
                <button
                  type="button"
                  onClick={() => onChange({ ...values, tripType: 'one-way' })}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    values.tripType === 'one-way'
                      ? 'bg-white text-slate-950 shadow-sm'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  One-way
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 h-9">
                  <Users className="w-3.5 h-3.5 text-slate-500" />
                  <select
                    aria-label="Passengers"
                    value={values.passengers}
                    onChange={(e) => onChange({ ...values, passengers: Number(e.target.value) })}
                    className="bg-transparent text-xs font-semibold text-slate-900 focus:outline-none"
                  >
                    {[1, 2, 3, 4, 5, 6].map((n) => (
                      <option key={n} value={n}>
                        {n} {n === 1 ? 'Traveler' : 'Travelers'}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 h-9">
                  <select
                    aria-label="Cabin class"
                    value={values.cabin}
                    onChange={(e) => onChange({ ...values, cabin: e.target.value as CabinClass })}
                    className="bg-transparent text-xs font-semibold text-slate-900 focus:outline-none"
                  >
                    <option value="economy">Economy / Main Cabin</option>
                    <option value="premium_economy">Extra Legroom</option>
                    <option value="first">Domestic First</option>
                  </select>
                </label>
              </div>
            </div>

            {/* Primary Inputs Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
              <div className="lg:col-span-5 flex flex-col sm:flex-row items-stretch sm:items-end gap-2">
                <AirportInput
                  label="From"
                  value={values.originCode}
                  selectedLabel={values.originLabel}
                  placeholder="City or US airport code"
                  onSelect={(airport: Airport) =>
                    onChange({
                      ...values,
                      originCode: airport.code,
                      originLabel: `${airport.city}, ${airport.state} (${airport.code})`,
                    })
                  }
                />

                <button
                  type="button"
                  onClick={handleSwap}
                  aria-label="Swap origin and destination"
                  className="h-11 w-11 shrink-0 flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition-colors self-end"
                >
                  <ArrowLeftRight className="w-4 h-4" />
                </button>

                <AirportInput
                  label="To"
                  value={values.destinationCode}
                  selectedLabel={values.destinationLabel}
                  placeholder="City or US airport code"
                  onSelect={(airport: Airport) =>
                    onChange({
                      ...values,
                      destinationCode: airport.code,
                      destinationLabel: `${airport.city}, ${airport.state} (${airport.code})`,
                    })
                  }
                />
              </div>

              <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Departure</label>
                  <div className="relative flex items-center">
                    <Calendar className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
                    <input
                      type="date"
                      required
                      value={values.departDate}
                      onChange={(e) => onChange({ ...values, departDate: e.target.value })}
                      className="w-full h-11 pl-9 pr-3 text-sm font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    {values.tripType === 'round-trip' ? 'Return' : 'One-way'}
                  </label>
                  <div className="relative flex items-center">
                    <Calendar className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
                    <input
                      type="date"
                      disabled={values.tripType === 'one-way'}
                      required={values.tripType === 'round-trip'}
                      min={values.departDate}
                      value={values.tripType === 'round-trip' ? values.returnDate : ''}
                      onChange={(e) => onChange({ ...values, returnDate: e.target.value })}
                      className="w-full h-11 pl-9 pr-3 text-sm font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
                    />
                  </div>
                </div>
              </div>

              <div className="lg:col-span-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 px-4 bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white text-sm font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors duration-150 whitespace-nowrap shrink-0"
                >
                  <Search className="w-4 h-4" />
                  <span>{loading ? 'Searching...' : 'Search Flights'}</span>
                </button>
              </div>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="mt-3 px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800"
              >
                {errorMessage}
              </div>
            )}
          </form>
        </div>
      </div>

      {/* Full-width 4-Column Trust Strip below hero split */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 py-4 grid grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <div className="font-mono text-sm font-semibold text-slate-950 tabular-nums">26 US Hubs</div>
            <div className="text-xs text-slate-500 mt-0.5">Coast-to-coast domestic coverage</div>
          </div>
          <div>
            <div className="font-mono text-sm font-semibold text-slate-950 tabular-nums">6 Major Carriers</div>
            <div className="text-xs text-slate-500 mt-0.5">Delta, United, American, JetBlue, Alaska, Southwest</div>
          </div>
          <div>
            <div className="font-mono text-sm font-semibold text-slate-950 tabular-nums">Zero Hidden Fees</div>
            <div className="text-xs text-slate-500 mt-0.5">Itemized US Excise, TSA &amp; PFC taxes upfront</div>
          </div>
          <div>
            <div className="font-mono text-sm font-semibold text-slate-950 tabular-nums">Instant E-Ticket</div>
            <div className="text-xs text-slate-500 mt-0.5">Live seat locking &amp; signed payment confirmation</div>
          </div>
        </div>
      </div>
    </section>
  );
};
