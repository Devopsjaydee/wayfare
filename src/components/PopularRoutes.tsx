import React, { useState } from 'react';
import { ArrowRight, MapPin } from 'lucide-react';

interface RoutePreset {
  id: string;
  city: string;
  state: string;
  originCode: string;
  originLabel: string;
  destinationCode: string;
  destinationLabel: string;
  metaLine: string;
  fromPrice: number;
  imageUrl: string;
  imageAlt: string;
}

const FEATURED_ROUTES: RoutePreset[] = [
  {
    id: 'nyc',
    city: 'New York',
    state: 'NY',
    originCode: 'LAX',
    originLabel: 'Los Angeles, CA (LAX)',
    destinationCode: 'JFK',
    destinationLabel: 'New York, NY (JFK)',
    metaLine: 'LAX to JFK · Nonstop · 5h 35m',
    fromPrice: 238,
    imageUrl: '/src/assets/images/dest_new_york_1795671456636.jpg',
    imageAlt: 'Manhattan skyline and East River bridges at golden hour in New York City',
  },
  {
    id: 'sfo',
    city: 'San Francisco',
    state: 'CA',
    originCode: 'ORD',
    originLabel: 'Chicago, IL (ORD)',
    destinationCode: 'SFO',
    destinationLabel: 'San Francisco, CA (SFO)',
    metaLine: 'ORD to SFO · Nonstop · 4h 25m',
    fromPrice: 194,
    imageUrl: '/src/assets/images/dest_san_francisco_1795671457268.jpg',
    imageAlt: 'Golden Gate Bridge emerging over coastal morning mist in San Francisco',
  },
  {
    id: 'mia',
    city: 'Miami Beach',
    state: 'FL',
    originCode: 'JFK',
    originLabel: 'New York, NY (JFK)',
    destinationCode: 'MIA',
    destinationLabel: 'Miami, FL (MIA)',
    metaLine: 'JFK to MIA · Nonstop · 3h 05m',
    fromPrice: 149,
    imageUrl: '/src/assets/images/dest_miami_1795671457609.jpg',
    imageAlt: 'Miami Beach coastline with Art Deco architecture and turquoise ocean waves',
  },
];

interface PopularRoutesProps {
  onSelectRoute: (preset: {
    originCode: string;
    originLabel: string;
    destinationCode: string;
    destinationLabel: string;
  }) => void;
}

export const PopularRoutes: React.FC<PopularRoutesProps> = ({ onSelectRoute }) => {
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});

  return (
    <section className="max-w-7xl mx-auto px-6 py-14">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-950 font-display">
            Popular US Domestic Corridors
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Select a high-frequency trunk route to view live schedules, seat availability, and fare classes.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {FEATURED_ROUTES.map((route) => {
          const imgFailed = failedIds[route.id];
          return (
            <button
              key={route.id}
              type="button"
              onClick={() =>
                onSelectRoute({
                  originCode: route.originCode,
                  originLabel: route.originLabel,
                  destinationCode: route.destinationCode,
                  destinationLabel: route.destinationLabel,
                })
              }
              className="group text-left bg-white rounded-xl border border-slate-200 overflow-hidden hover:-translate-y-0.5 hover:shadow-md transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
            >
              <div className="aspect-[4/3] w-full bg-slate-100 overflow-hidden relative">
                {!imgFailed ? (
                  <img
                    src={route.imageUrl}
                    alt={route.imageAlt}
                    referrerPolicy="no-referrer"
                    onError={() => setFailedIds((prev) => ({ ...prev, [route.id]: true }))}
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-slate-200 to-slate-300 flex flex-col items-center justify-center text-slate-600 p-4">
                    <MapPin className="w-8 h-8 mb-2" />
                    <span className="text-sm font-semibold">{route.city}, {route.state}</span>
                  </div>
                )}
              </div>

              <div className="p-5">
                <div className="text-xs text-slate-500 font-medium">{route.metaLine}</div>
                <div className="mt-1.5 flex items-baseline justify-between gap-4">
                  <h3 className="text-lg font-semibold text-slate-950 font-display">
                    {route.city}, {route.state}
                  </h3>
                  <div className="text-right shrink-0">
                    <span className="text-xs text-slate-500 mr-1">From</span>
                    <span className="font-mono text-base font-semibold text-slate-950 tabular-nums">
                      ${route.fromPrice}
                    </span>
                  </div>
                </div>
                <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-blue-700">
                  <span>Search live fares</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
