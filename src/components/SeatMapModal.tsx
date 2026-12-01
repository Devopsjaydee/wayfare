import React, { useEffect, useState } from 'react';
import { ArrowRight, Check, Info, X } from 'lucide-react';
import type { FareTierId, FlightOffer, SeatInfo } from '../../shared/types.ts';
import { formatCurrency } from '../utils/format.ts';

interface SeatMapModalProps {
  outboundFlight: FlightOffer;
  returnFlight?: FlightOffer;
  fareId: FareTierId;
  passengers: number;
  initialSeatsOutbound: string[];
  initialSeatsReturn: string[];
  onClose: () => void;
  onConfirmSeats: (outboundSeats: string[], returnSeats: string[]) => void;
}

export const SeatMapModal: React.FC<SeatMapModalProps> = ({
  outboundFlight,
  returnFlight,
  fareId,
  passengers,
  initialSeatsOutbound,
  initialSeatsReturn,
  onClose,
  onConfirmSeats,
}) => {
  const [leg, setLeg] = useState<'outbound' | 'return'>('outbound');
  const [outSeats, setOutSeats] = useState<SeatInfo[]>([]);
  const [retSeats, setRetSeats] = useState<SeatInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedOut, setSelectedOut] = useState<string[]>(initialSeatsOutbound);
  const [selectedRet, setSelectedRet] = useState<string[]>(initialSeatsReturn);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    const loads: Promise<void>[] = [
      fetch(`/api/flights/${encodeURIComponent(outboundFlight.id)}/seats`)
        .then((r) => r.json())
        .then((data) => {
          if (active && Array.isArray(data.seats)) setOutSeats(data.seats);
        }),
    ];

    if (returnFlight) {
      loads.push(
        fetch(`/api/flights/${encodeURIComponent(returnFlight.id)}/seats`)
          .then((r) => r.json())
          .then((data) => {
            if (active && Array.isArray(data.seats)) setRetSeats(data.seats);
          })
      );
    }

    Promise.all(loads)
      .catch(() => {
        if (active) setError('Unable to load live aircraft seat map.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [outboundFlight.id, returnFlight]);

  const currentSeats = leg === 'outbound' ? outSeats : retSeats;
  const currentSelected = leg === 'outbound' ? selectedOut : selectedRet;
  const setCurrentSelected = leg === 'outbound' ? setSelectedOut : setSelectedRet;

  const getSeatFee = (seat: SeatInfo): number => {
    if (fareId === 'first') return seat.cabin === 'first' ? 0 : 0;
    if (fareId === 'main') {
      if (seat.cabin === 'economy') return 0;
      return seat.price;
    }
    return seat.price;
  };

  const toggleSeat = (seat: SeatInfo) => {
    if (seat.occupied) return;
    if (fareId === 'first' && seat.cabin !== 'first') return;
    if (fareId !== 'first' && seat.cabin === 'first') return;

    if (currentSelected.includes(seat.seatNumber)) {
      setCurrentSelected(currentSelected.filter((s) => s !== seat.seatNumber));
    } else if (currentSelected.length < passengers) {
      setCurrentSelected([...currentSelected, seat.seatNumber]);
    } else {
      setCurrentSelected([...currentSelected.slice(1), seat.seatNumber]);
    }
  };

  const rows = Array.from(new Set(currentSeats.map((s) => s.row))).sort((a, b) => a - b);

  const totalSeatFee =
    selectedOut.reduce((sum, sNum) => {
      const s = outSeats.find((x) => x.seatNumber === sNum);
      return sum + (s ? getSeatFee(s) : 0);
    }, 0) +
    selectedRet.reduce((sum, sNum) => {
      const s = retSeats.find((x) => x.seatNumber === sNum);
      return sum + (s ? getSeatFee(s) : 0);
    }, 0);

  const readyToContinue =
    selectedOut.length === passengers && (!returnFlight || selectedRet.length === passengers);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold text-slate-950 font-display">Select Aircraft Seats</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Choose {passengers} {passengers === 1 ? 'seat' : 'seats'} per flight leg ·{' '}
              {fareId === 'first'
                ? 'Domestic First cabin rows 1–4'
                : 'Extra Legroom rows 6–10 & 14, or Economy rows 11–24'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close seat map"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Leg Switcher if Round Trip */}
        {returnFlight && (
          <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex items-center gap-3">
            <button
              type="button"
              onClick={() => setLeg('outbound')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                leg === 'outbound'
                  ? 'bg-blue-700 text-white'
                  : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              Outbound: {outboundFlight.origin.code} to {outboundFlight.destination.code} ({selectedOut.length}/{passengers})
            </button>
            <button
              type="button"
              onClick={() => setLeg('return')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                leg === 'return'
                  ? 'bg-blue-700 text-white'
                  : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              Return: {returnFlight.origin.code} to {returnFlight.destination.code} ({selectedRet.length}/{passengers})
            </button>
          </div>
        )}

        {/* Seat Grid Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <div className="py-16 text-center text-sm text-slate-500">Loading live cabin configuration...</div>
          ) : error ? (
            <div className="py-12 text-center text-sm text-red-700">{error}</div>
          ) : (
            <div className="max-w-lg mx-auto">
              {/* Legend */}
              <div className="flex flex-wrap items-center justify-center gap-5 text-xs text-slate-600 mb-6 pb-4 border-b border-slate-100">
                <span className="flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded border border-slate-300 bg-white inline-block" />
                  Available
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded border border-blue-700 bg-blue-50 inline-block" />
                  Extra Legroom
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded bg-blue-700 inline-block" />
                  Selected
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded bg-slate-200 inline-block" />
                  Occupied
                </span>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-2">
                {rows.map((rowNum) => {
                  const rowSeats = currentSeats.filter((s) => s.row === rowNum);
                  const isFirst = rowNum <= 4;
                  const leftCols = isFirst ? ['A', 'B'] : ['A', 'B', 'C'];
                  const rightCols = isFirst ? ['E', 'F'] : ['D', 'E', 'F'];

                  const renderSeatBtn = (col: string) => {
                    const seat = rowSeats.find((s) => s.column === col);
                    if (!seat) return <div key={col} className="w-10 h-10" />;
                    const selected = currentSelected.includes(seat.seatNumber);
                    const cabinLocked =
                      (fareId === 'first' && seat.cabin !== 'first') ||
                      (fareId !== 'first' && seat.cabin === 'first');
                    const disabled = seat.occupied || cabinLocked;
                    const fee = getSeatFee(seat);

                    return (
                      <button
                        key={seat.seatNumber}
                        type="button"
                        disabled={disabled}
                        onClick={() => toggleSeat(seat)}
                        title={`${seat.seatNumber} · ${seat.cabin.replace('_', ' ')} · ${
                          seat.occupied ? 'Occupied' : fee === 0 ? 'Included' : `+$${fee}`
                        }`}
                        className={`w-10 h-10 rounded-lg text-[11px] font-mono font-semibold flex flex-col items-center justify-center border transition-colors ${
                          selected
                            ? 'bg-blue-700 border-blue-700 text-white'
                            : disabled
                              ? 'bg-slate-200 border-slate-200 text-slate-400 cursor-not-allowed'
                              : seat.cabin === 'extra_legroom'
                                ? 'bg-blue-50 border-blue-300 text-blue-900 hover:border-blue-700'
                                : 'bg-white border-slate-300 text-slate-800 hover:border-blue-700'
                        }`}
                      >
                        <span>{seat.seatNumber}</span>
                        {!disabled && !selected && fee > 0 && (
                          <span className="text-[9px] font-sans font-normal opacity-80">${fee}</span>
                        )}
                      </button>
                    );
                  };

                  return (
                    <React.Fragment key={rowNum}>
                      {rowNum === 6 && (
                        <div className="pt-3 pb-1 text-center text-[11px] font-semibold text-slate-500 border-t border-slate-200">
                          Main Cabin &amp; Extra Legroom
                        </div>
                      )}
                      {rowNum === 14 && (
                        <div className="py-1 text-center text-[11px] font-medium text-amber-800 flex items-center justify-center gap-1">
                          <Info className="w-3 h-3" /> Exit Row 14
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-1.5">
                          {leftCols.map(renderSeatBtn)}
                        </div>
                        <span className="font-mono text-xs text-slate-400 w-6 text-center tabular-nums">
                          {rowNum}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {rightCols.map(renderSeatBtn)}
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-white flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-sm text-slate-700">
            <span className="font-medium">Selected:</span>{' '}
            <span className="font-mono font-semibold text-slate-950">
              {selectedOut.length > 0 ? selectedOut.join(', ') : 'None'}
              {returnFlight && ` / Return: ${selectedRet.length > 0 ? selectedRet.join(', ') : 'None'}`}
            </span>
            <span className="mx-2 text-slate-300">·</span>
            <span className="font-mono font-semibold text-slate-950 tabular-nums">
              Seat fees: {formatCurrency(totalSeatFee)}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onConfirmSeats([], [])}
              className="px-4 py-2 text-xs font-semibold text-slate-700 hover:text-slate-950 border border-slate-200 rounded-lg"
            >
              Skip (Auto-Assign)
            </button>
            <button
              type="button"
              disabled={!readyToContinue}
              onClick={() => onConfirmSeats(selectedOut, selectedRet)}
              className="px-5 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-lg flex items-center gap-1.5 transition-colors"
            >
              {readyToContinue ? <Check className="w-3.5 h-3.5" /> : null}
              <span>Continue to Checkout</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
