import React, { useEffect, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import type { Airport } from '../../shared/types.ts';

interface AirportInputProps {
  label: string;
  value: string;
  selectedLabel: string;
  placeholder: string;
  onSelect: (airport: Airport) => void;
}

export const AirportInput: React.FC<AirportInputProps> = ({
  label,
  value,
  selectedLabel,
  placeholder,
  onSelect,
}) => {
  const [query, setQuery] = useState(selectedLabel || value);
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<Airport[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuery(selectedLabel || value);
  }, [selectedLabel, value]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    let active = true;
    const term = open && query === selectedLabel ? '' : query;
    fetch(`/api/airports?q=${encodeURIComponent(term)}`)
      .then((r) => r.json())
      .then((data) => {
        if (active && Array.isArray(data.airports)) {
          setResults(data.airports);
        }
      })
      .catch(() => {
        if (active) setResults([]);
      });
    return () => {
      active = false;
    };
  }, [query, open, selectedLabel]);

  return (
    <div ref={containerRef} className="relative flex-1 min-w-0">
      <label className="block text-xs font-medium text-slate-500 mb-1">{label}</label>
      <div className="relative flex items-center">
        <MapPin className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
        <input
          type="text"
          value={query}
          placeholder={placeholder}
          onFocus={() => {
            setOpen(true);
            setQuery('');
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onBlur={() => {
            setTimeout(() => {
              if (!open) return;
              setQuery(selectedLabel || value);
            }, 180);
          }}
          className="w-full h-11 pl-9 pr-3 text-sm font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15 truncate"
        />
      </div>

      {open && results.length > 0 && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white border border-slate-200 rounded-xl shadow-lg max-h-72 overflow-y-auto py-1"
        >
          {results.map((airport) => (
            <button
              key={airport.code}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onSelect(airport);
                setQuery(`${airport.city}, ${airport.state} (${airport.code})`);
                setOpen(false);
              }}
              className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 flex items-center justify-between gap-3 transition-colors"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 truncate">
                  {airport.city}, {airport.state}
                </div>
                <div className="text-xs text-slate-500 truncate">{airport.name}</div>
              </div>
              <span className="font-mono text-xs font-semibold text-blue-700 shrink-0">
                {airport.code}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
