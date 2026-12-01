import { type FormEvent, useState } from 'react';
import { Analytics } from '@vercel/analytics/react';
import { AdminDashboard } from './AdminDashboard.tsx';

const TOKEN_KEY = 'wayfare_admin_token';

export default function AdminApp() {
  const [token, setToken] = useState<string | null>(() => sessionStorage.getItem(TOKEN_KEY));
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const logout = () => {
    sessionStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setPassword('');
    setError(null);
  };

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/john/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const json = (await res.json().catch(() => ({}))) as { token?: string; error?: string };
      if (!res.ok || !json.token) {
        throw new Error(json.error || 'Login failed.');
      }
      sessionStorage.setItem(TOKEN_KEY, json.token);
      setToken(json.token);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (token) {
    return (
      <>
        <AdminDashboard token={token} onLogout={logout} />
        <Analytics />
      </>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 px-4">
      <div className="w-full max-w-sm">
        <div className="flex items-center justify-center gap-2 mb-8">
          <span className="text-2xl font-bold tracking-tight text-white font-display">Wayfare</span>
          <span className="text-xs font-semibold uppercase tracking-widest text-blue-400 border border-blue-400/40 rounded-full px-2 py-0.5">
            Admin
          </span>
        </div>

        <form
          onSubmit={handleLogin}
          className="bg-white rounded-2xl shadow-2xl p-8 space-y-5"
        >
          <div>
            <h1 className="text-lg font-bold text-slate-900 font-display">Restricted access</h1>
            <p className="text-sm text-slate-500 mt-1">Enter the admin password to continue.</p>
          </div>

          <label className="block">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Password
            </span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
              autoComplete="current-password"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none"
              placeholder="••••••••••"
            />
          </label>

          {error && (
            <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || password.length === 0}
            className="w-full bg-blue-700 hover:bg-blue-800 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold rounded-lg px-4 py-2.5 transition-colors"
          >
            {submitting ? 'Verifying…' : 'Unlock dashboard'}
          </button>
        </form>

        <p className="text-center text-xs text-slate-500 mt-6">
          Protected area · unauthorized access is prohibited
        </p>
      </div>
      <Analytics />
    </div>
  );
}
