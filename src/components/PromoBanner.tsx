import React, { useState } from 'react';
import { Check, X } from 'lucide-react';

interface PromoBannerProps {
  appliedCoupon: string;
  onApplyCoupon: (code: string) => void;
}

export const PromoBanner: React.FC<PromoBannerProps> = ({ appliedCoupon, onApplyCoupon }) => {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  const isApplied = appliedCoupon.toUpperCase() === 'WAYFARE30';

  return (
    <div className="bg-slate-950 text-white border-b border-slate-800">
      <div className="max-w-7xl mx-auto px-6 min-h-[38px] py-1.5 flex items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
          <span className="font-semibold text-blue-300">First Flight:</span>
          <span className="text-slate-100">
            Use code <span className="font-mono font-bold text-white">WAYFARE30</span> for 30% off your first flight ticket
          </span>
          <span aria-hidden="true" className="text-slate-600 hidden sm:inline">·</span>
          <span className="text-slate-300 hidden sm:inline">
            Repeat flyers automatically receive 20% off all flights worldwide
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onApplyCoupon('WAYFARE30')}
            className="text-xs font-semibold text-blue-300 hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            {isApplied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-300">WAYFARE30 Active</span>
              </>
            ) : (
              <span>Apply WAYFARE30</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss promotion banner"
            className="text-slate-400 hover:text-white p-0.5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
