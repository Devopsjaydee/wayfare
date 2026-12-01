import React from 'react';
import type { UserProfile } from '../../shared/types.ts';
import { formatCurrencyExact } from '../utils/format.ts';

export type ActivePage = 'search' | 'status' | 'trips' | 'sheets' | 'account' | 'gateway' | 'terms';

interface NavbarProps {
  activePage: ActivePage;
  currentUser: UserProfile | null;
  onNavigate: (page: ActivePage) => void;
  onOpenAuth: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activePage,
  currentUser,
  onNavigate,
  onOpenAuth,
}) => {
  const navItems: { id: ActivePage; label: string }[] = [
    { id: 'search', label: 'Book Flights' },
    { id: 'status', label: 'Flight Status' },
    { id: 'trips', label: 'My Trips' },
    { id: 'sheets', label: 'Google Sheets' },
    { id: 'account', label: 'My Account' },
    { id: 'gateway', label: 'API & Gateway' },
  ];

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={() => onNavigate('search')}
          className="text-xl font-bold tracking-tight text-slate-950 font-display whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 rounded"
        >
          Wayfare
        </button>

        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6">
          {navItems.map((item) => {
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`text-sm font-medium whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                  isActive
                    ? 'text-blue-700 border-blue-700'
                    : 'text-slate-600 border-transparent hover:text-slate-950 hover:border-slate-300'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          {currentUser ? (
            <button
              type="button"
              onClick={() => onNavigate('account')}
              className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-blue-700 rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 font-mono tabular-nums"
            >
              Wallet {formatCurrencyExact(currentUser.walletBalance)}
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
          )}
        </div>
      </div>

      <nav
        aria-label="Mobile navigation"
        className="flex md:hidden items-center gap-4 px-6 py-2 border-t border-slate-100 overflow-x-auto"
      >
        {navItems.map((item) => {
          const isActive = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`text-xs font-medium whitespace-nowrap shrink-0 py-1 ${
                isActive ? 'text-blue-700 font-semibold' : 'text-slate-600'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
