import React, { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import type { CustomerReview } from '../../shared/types.ts';

interface CustomerReviewsProps {
  authToken: string | null;
  onRequireAuth: () => void;
}

export const CustomerReviews: React.FC<CustomerReviewsProps> = ({ authToken, onRequireAuth }) => {
  const [reviews, setReviews] = useState<CustomerReview[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [city, setCity] = useState('');
  const [route, setRoute] = useState('');
  const [airline, setAirline] = useState('Delta Air Lines');
  const [headline, setHeadline] = useState('');
  const [comment, setComment] = useState('');
  const [rating, setRating] = useState(5);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/reviews')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.reviews)) setReviews(data.reviews);
      })
      .catch(() => {});
  }, []);

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      onRequireAuth();
      return;
    }
    setFormError(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ city, route, airline, headline, comment, rating }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not publish review.');
      setReviews((prev) => [json.review, ...prev]);
      setShowForm(false);
      setCity('');
      setRoute('');
      setHeadline('');
      setComment('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to submit review.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="max-w-7xl mx-auto px-6 py-12 border-t border-slate-200">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-950 font-display">
            Verified Traveler Reviews
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Feedback from US domestic flyers booking tickets and earning 2% Wayfare Wallet rewards.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (!authToken) {
              onRequireAuth();
            } else {
              setShowForm((prev) => !prev);
            }
          }}
          className="px-4 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-200 hover:border-blue-700 rounded-lg self-start transition-colors"
        >
          {showForm ? 'Cancel Review' : 'Write a Review'}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmitReview}
          className="bg-white border border-slate-200 rounded-xl p-6 mb-8 grid grid-cols-1 sm:grid-cols-2 gap-4"
        >
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Your City &amp; State</label>
            <input
              type="text"
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Boston, MA"
              className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Route Flown</label>
            <input
              type="text"
              required
              value={route}
              onChange={(e) => setRoute(e.target.value)}
              placeholder="BOS to SFO"
              className="w-full h-10 px-3 text-sm font-mono uppercase bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">US Carrier</label>
            <select
              value={airline}
              onChange={(e) => setAirline(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
            >
              <option>Delta Air Lines</option>
              <option>United Airlines</option>
              <option>American Airlines</option>
              <option>JetBlue Airways</option>
              <option>Alaska Airlines</option>
              <option>Southwest Airlines</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Rating</label>
            <select
              value={rating}
              onChange={(e) => setRating(Number(e.target.value))}
              className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
            >
              <option value={5}>5 / 5 — Excellent</option>
              <option value={4}>4 / 5 — Very Good</option>
              <option value={3}>3 / 5 — Good</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Headline</label>
            <input
              type="text"
              required
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="Smooth seat selection and instant 2% cashback"
              className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Your Experience</label>
            <textarea
              required
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Share details on your booking, seat selection, and wallet rewards..."
              className="w-full p-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
            />
          </div>
          {formError && (
            <div className="sm:col-span-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {formError}
            </div>
          )}
          <div className="sm:col-span-2 flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg"
            >
              {submitting ? 'Publishing...' : 'Publish Verified Review'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {reviews.slice(0, 6).map((rev) => (
          <article
            key={rev.id}
            className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                <span className="font-mono font-medium text-slate-700">{rev.route}</span>
                <span>{rev.airline}</span>
              </div>

              <div className="flex items-center gap-0.5 mt-3" aria-label={`${rev.rating} out of 5 stars`}>
                {Array.from({ length: rev.rating }).map((_, idx) => (
                  <Star key={idx} className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                ))}
              </div>

              <h3 className="text-base font-semibold text-slate-950 font-display mt-2.5 leading-snug">
                {rev.headline}
              </h3>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">{rev.comment}</p>
            </div>

            <div className="mt-5 pt-4 border-t border-slate-100 text-xs text-slate-500">
              <span className="font-semibold text-slate-900">{rev.authorName}</span>
              <span aria-hidden="true"> · </span>
              <span>{rev.city}</span>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
};
