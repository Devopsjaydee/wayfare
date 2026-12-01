import React from 'react';
import { ArrowLeft } from 'lucide-react';

interface TermsPageProps {
  onBack: () => void;
}

export const TermsPage: React.FC<TermsPageProps> = ({ onBack }) => {
  return (
    <section className="max-w-4xl mx-auto px-6 py-10 space-y-8">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-950"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to flights</span>
      </button>

      <div className="bg-white border border-slate-200 rounded-2xl p-6 md:p-10 space-y-8">
        <div className="border-b border-slate-100 pb-6">
          <p className="text-xs font-medium text-slate-500">Effective Date: November 2026 · United States Domestic Carriage</p>
          <h1 className="text-3xl font-bold tracking-tight text-slate-950 font-display mt-2">
            Terms &amp; Conditions
          </h1>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">
            These Terms &amp; Conditions govern US domestic flight reservations, Wayfare Wallet 2% reward credits, payment processing, and passenger rights on the Wayfare platform.
          </p>
        </div>

        <div className="space-y-6 text-sm text-slate-700 leading-relaxed">
          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-950 font-display">
              1. Ticket Issuance &amp; US Federal Taxes
            </h2>
            <p>
              All fares displayed at checkout include base airfare plus mandatory US federal aviation charges calculated server-side: the 7.5% US Domestic Transportation Excise Tax, the TSA September 11th Security Fee ($5.60 per one-way direction per traveler), and applicable airport Passenger Facility Charges ($4.50 per segment).
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-950 font-display">
              2. US DOT 24-Hour Free Cancellation &amp; Refunds
            </h2>
            <p>
              In accordance with US Department of Transportation regulations, reservations booked at least 7 days prior to scheduled departure may be cancelled within 24 hours of ticket issuance for a full refund back to the original payment method and Wayfare Wallet without penalty. Domestic First fares remain 100% refundable up to departure.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-950 font-display">
              3. Wayfare Wallet &amp; 2% Booking Reward Program
            </h2>
            <p>
              Registered account holders automatically receive a 2% reward credit calculated on the total ticket booking amount (including base fare, seat fees, baggage, and taxes) upon payment capture. Rewards are credited immediately to the traveler’s Wayfare Wallet in USD, never expire while the account remains active, and can be redeemed toward future flight purchases or split-paid alongside a credit/debit card. Wallet credits have no cash withdrawal value and are non-transferable.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-950 font-display">
              4. TSA Secure Flight &amp; Traveler Accuracy
            </h2>
            <p>
              Travelers must enter their full legal name and date of birth exactly as printed on the government-issued photo ID (REAL ID or US Passport) presented at TSA security checkpoints. Known Traveler Numbers (TSA PreCheck) must be supplied prior to online check-in.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-950 font-display">
              5. Payment Gateway Authorization &amp; Disputes
            </h2>
            <p>
              Card payments are authorized through the Wayfare Pay Gateway with Luhn verification and signed webhook receipts. If a flight booking is cancelled and refunded, any card portion is returned to the original card and any redeemed Wayfare Wallet credits are restored to your account balance immediately.
            </p>
          </section>
        </div>
      </div>
    </section>
  );
};
