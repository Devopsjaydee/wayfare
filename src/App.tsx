import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { Analytics } from '@vercel/analytics/react';
import type { BookingRecord, FareOption, FlightOffer, UserProfile } from '../shared/types.ts';
import { AuthModal } from './components/AuthModal.tsx';
import { BookingConfirmation } from './components/BookingConfirmation.tsx';
import { CheckoutView } from './components/CheckoutView.tsx';
import { CustomerReviews } from './components/CustomerReviews.tsx';
import { FlightResults } from './components/FlightResults.tsx';
import { FlightSearchHero, type SearchFormValues } from './components/FlightSearchHero.tsx';
import { FlightStatusView } from './components/FlightStatusView.tsx';
import { GatewayConsoleView } from './components/GatewayConsoleView.tsx';
import { GoogleSheetsView } from './components/GoogleSheetsView.tsx';
import { MyAccountView } from './components/MyAccountView.tsx';
import { MyTripsView } from './components/MyTripsView.tsx';
import { Navbar, type ActivePage } from './components/Navbar.tsx';
import { Newsletter } from './components/Newsletter.tsx';
import { PopularRoutes } from './components/PopularRoutes.tsx';
import { PromoBanner } from './components/PromoBanner.tsx';
import { SeatMapModal } from './components/SeatMapModal.tsx';
import { TermsPage } from './components/TermsPage.tsx';
import { googleSignIn, googleSignOut, initGoogleAuth } from './services/googleWorkspace.ts';
import { getDefaultDates } from './utils/format.ts';

type BookingStage = 'browse' | 'checkout' | 'confirmed';

export default function App() {
  const defaultDates = getDefaultDates();

  const [activePage, setActivePage] = useState<ActivePage>('search');
  const [stage, setStage] = useState<BookingStage>('browse');

  // Auth session held strictly in React memory
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'signup' | null>(null);
  const [appliedCoupon, setAppliedCoupon] = useState<string>('');

  const [searchValues, setSearchValues] = useState<SearchFormValues>({
    tripType: 'round-trip',
    originCode: 'JFK',
    originLabel: 'New York, NY (JFK)',
    destinationCode: 'LAX',
    destinationLabel: 'Los Angeles, CA (LAX)',
    departDate: defaultDates.depart,
    returnDate: defaultDates.ret,
    passengers: 1,
    cabin: 'economy',
  });

  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [outboundOffers, setOutboundOffers] = useState<FlightOffer[]>([]);
  const [returnOffers, setReturnOffers] = useState<FlightOffer[]>([]);

  const [selectedOutbound, setSelectedOutbound] = useState<{
    flight: FlightOffer;
    fare: FareOption;
  } | null>(null);
  const [selectedReturn, setSelectedReturn] = useState<{
    flight: FlightOffer;
    fare: FareOption;
  } | null>(null);

  const [showSeatMap, setShowSeatMap] = useState(false);
  const [selectedSeatsOutbound, setSelectedSeatsOutbound] = useState<string[]>([]);
  const [selectedSeatsReturn, setSelectedSeatsReturn] = useState<string[]>([]);

  const [confirmedBooking, setConfirmedBooking] = useState<BookingRecord | null>(null);
  const [sheetsFocusedBooking, setSheetsFocusedBooking] = useState<BookingRecord | null>(null);

  // Google Workspace OAuth state (token held strictly in React/JS memory)
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [googleToken, setGoogleToken] = useState<string | null>(null);
  const [googleAuthLoading, setGoogleAuthLoading] = useState(false);
  const [googleAuthError, setGoogleAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (user, token) => {
        setGoogleUser(user);
        setGoogleToken(token);
      },
      () => {
        setGoogleToken(null);
      }
    );
    return unsubscribe;
  }, []);

  const handleGoogleSignIn = async () => {
    setGoogleAuthLoading(true);
    setGoogleAuthError(null);
    try {
      const { user, accessToken } = await googleSignIn();
      setGoogleUser(user);
      setGoogleToken(accessToken);
    } catch (err) {
      setGoogleAuthError(
        err instanceof Error ? err.message : 'Google Sign-In was cancelled or failed.'
      );
    } finally {
      setGoogleAuthLoading(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await googleSignOut();
    setGoogleUser(null);
    setGoogleToken(null);
  };

  const resultsRef = useRef<HTMLDivElement>(null);

  const runFlightSearch = async (values: SearchFormValues) => {
    setSearching(true);
    setSearchError(null);
    setSelectedOutbound(null);
    setSelectedReturn(null);
    setSelectedSeatsOutbound([]);
    setSelectedSeatsReturn([]);
    setStage('browse');
    setActivePage('search');

    try {
      const params = new URLSearchParams({
        origin: values.originCode,
        destination: values.destinationCode,
        date: values.departDate,
        passengers: String(values.passengers),
        cabin: values.cabin,
      });
      if (values.tripType === 'round-trip' && values.returnDate) {
        params.set('returnDate', values.returnDate);
      }

      const res = await fetch(`/api/flights/search?${params.toString()}`);
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) {
        throw new Error(json?.error || `Flight search failed (HTTP ${res.status}).`);
      }

      setOutboundOffers(json.outbound || []);
      setReturnOffers(json.returnFlights || []);
      setHasSearched(true);

      setTimeout(() => {
        resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 80);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Unable to search flights.');
    } finally {
      setSearching(false);
    }
  };

  const handleSelectOutbound = (flight: FlightOffer, fare: FareOption) => {
    setSelectedOutbound({ flight, fare });
    if (searchValues.tripType === 'one-way' || returnOffers.length === 0) {
      setShowSeatMap(true);
    }
  };

  const handleSelectReturn = (flight: FlightOffer, fare: FareOption) => {
    setSelectedReturn({ flight, fare });
    if (selectedOutbound) {
      setShowSeatMap(true);
    }
  };

  const handleSelectPresetRoute = (preset: {
    originCode: string;
    originLabel: string;
    destinationCode: string;
    destinationLabel: string;
  }) => {
    const nextValues: SearchFormValues = {
      ...searchValues,
      originCode: preset.originCode,
      originLabel: preset.originLabel,
      destinationCode: preset.destinationCode,
      destinationLabel: preset.destinationLabel,
    };
    setSearchValues(nextValues);
    runFlightSearch(nextValues);
  };

  const handleNavigate = (page: ActivePage) => {
    setActivePage(page);
    if (page === 'search') {
      setStage('browse');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <PromoBanner
        appliedCoupon={appliedCoupon}
        onApplyCoupon={(code) => setAppliedCoupon(code)}
      />
      <Navbar
        activePage={activePage}
        currentUser={currentUser}
        onNavigate={handleNavigate}
        onOpenAuth={() => setAuthModalMode('login')}
      />

      <main className="flex-1">
        {activePage === 'terms' ? (
          <TermsPage onBack={() => handleNavigate('search')} />
        ) : activePage === 'status' ? (
          <FlightStatusView />
        ) : activePage === 'account' ? (
          <MyAccountView
            authToken={authToken}
            currentUser={currentUser}
            onRequireAuth={(mode) => setAuthModalMode(mode)}
            onUserUpdated={(user) => setCurrentUser(user)}
            onSignOut={() => {
              setAuthToken(null);
              setCurrentUser(null);
              handleNavigate('search');
            }}
            onOpenBooking={(booking) => {
              setConfirmedBooking(booking);
              setStage('confirmed');
              setActivePage('search');
            }}
            onOpenTerms={() => handleNavigate('terms')}
          />
        ) : activePage === 'trips' ? (
          <MyTripsView
            onOpenBooking={(booking) => {
              setConfirmedBooking(booking);
              setStage('confirmed');
              setActivePage('search');
            }}
            onStartSearch={() => {
              setActivePage('search');
              setStage('browse');
            }}
          />
        ) : activePage === 'sheets' ? (
          <GoogleSheetsView
            googleUser={googleUser}
            googleToken={googleToken}
            authLoading={googleAuthLoading}
            authError={googleAuthError}
            focusedBooking={sheetsFocusedBooking}
            onSignIn={handleGoogleSignIn}
            onSignOut={handleGoogleSignOut}
            onTokenExpired={() => setGoogleToken(null)}
          />
        ) : activePage === 'gateway' ? (
          <GatewayConsoleView />
        ) : stage === 'confirmed' && confirmedBooking ? (
          <BookingConfirmation
            booking={confirmedBooking}
            onBookingUpdated={(updated) => setConfirmedBooking(updated)}
            onBookAnother={() => {
              setConfirmedBooking(null);
              setStage('browse');
              setActivePage('search');
            }}
            onExportToSheets={(bookingToSync) => {
              setSheetsFocusedBooking(bookingToSync);
              handleNavigate('sheets');
            }}
          />
        ) : stage === 'checkout' && selectedOutbound ? (
          <CheckoutView
            outboundFlight={selectedOutbound.flight}
            returnFlight={selectedReturn?.flight}
            fareId={selectedOutbound.fare.id}
            passengersCount={searchValues.passengers}
            selectedSeatsOutbound={selectedSeatsOutbound}
            selectedSeatsReturn={selectedSeatsReturn}
            authToken={authToken}
            currentUser={currentUser}
            initialCouponCode={appliedCoupon}
            onRequireAuth={(mode) => setAuthModalMode(mode)}
            onUserUpdated={(user) => setCurrentUser(user)}
            onOpenTerms={() => handleNavigate('terms')}
            onBack={() => setStage('browse')}
            onEditSeats={() => setShowSeatMap(true)}
            onBookingCompleted={(booking) => {
              setConfirmedBooking(booking);
              setStage('confirmed');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        ) : (
          <>
            <FlightSearchHero
              values={searchValues}
              loading={searching}
              errorMessage={searchError}
              onChange={setSearchValues}
              onSubmit={runFlightSearch}
            />

            <div ref={resultsRef}>
              {hasSearched && (
                <>
                  <FlightResults
                    title={`Outbound Flights: ${searchValues.originCode} to ${searchValues.destinationCode}`}
                    subtitle={`${searchValues.departDate} · ${outboundOffers.length} options · Earn 2% wallet reward`}
                    offers={outboundOffers}
                    passengers={searchValues.passengers}
                    selectedFlightId={selectedOutbound?.flight.id}
                    selectedFareId={selectedOutbound?.fare.id}
                    onSelectOffer={handleSelectOutbound}
                  />

                  {searchValues.tripType === 'round-trip' && selectedOutbound && returnOffers.length > 0 && (
                    <FlightResults
                      title={`Return Flights: ${searchValues.destinationCode} to ${searchValues.originCode}`}
                      subtitle={`${searchValues.returnDate} · Outbound selected (${selectedOutbound.flight.segments[0].flightNumber} · ${selectedOutbound.fare.name}) — choose your return`}
                      offers={returnOffers}
                      passengers={searchValues.passengers}
                      selectedFlightId={selectedReturn?.flight.id}
                      selectedFareId={selectedReturn?.fare.id}
                      onSelectOffer={handleSelectReturn}
                    />
                  )}
                </>
              )}
            </div>

            {!hasSearched && <PopularRoutes onSelectRoute={handleSelectPresetRoute} />}

            <CustomerReviews
              authToken={authToken}
              onRequireAuth={() => setAuthModalMode('login')}
            />

            <Newsletter
              googleUser={googleUser}
              googleToken={googleToken}
              authLoading={googleAuthLoading}
              onSignIn={handleGoogleSignIn}
              onTokenExpired={() => setGoogleToken(null)}
              onOpenSheetsWorkspace={() => handleNavigate('sheets')}
            />
          </>
        )}
      </main>

      {showSeatMap && selectedOutbound && (
        <SeatMapModal
          outboundFlight={selectedOutbound.flight}
          returnFlight={selectedReturn?.flight}
          fareId={selectedOutbound.fare.id}
          passengers={searchValues.passengers}
          initialSeatsOutbound={selectedSeatsOutbound}
          initialSeatsReturn={selectedSeatsReturn}
          onClose={() => setShowSeatMap(false)}
          onConfirmSeats={(outSeats, retSeats) => {
            setSelectedSeatsOutbound(outSeats);
            setSelectedSeatsReturn(retSeats);
            setShowSeatMap(false);
            setStage('checkout');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}

      {authModalMode && (
        <AuthModal
          initialMode={authModalMode}
          onClose={() => setAuthModalMode(null)}
          onAuthenticated={(token, user) => {
            setAuthToken(token);
            setCurrentUser(user);
            setAuthModalMode(null);
          }}
        />
      )}

      <footer className="bg-white border-t border-slate-200 mt-16">
        <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-3">
            <span className="font-display font-bold text-slate-900">Wayfare</span>
            <span aria-hidden="true">·</span>
            <span>US Domestic Air Ticketing &amp; 2% Wallet Rewards</span>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <button type="button" onClick={() => handleNavigate('search')} className="hover:text-slate-900">
              Book Flights
            </button>
            <button type="button" onClick={() => handleNavigate('status')} className="hover:text-slate-900">
              Flight Status
            </button>
            <button type="button" onClick={() => handleNavigate('account')} className="hover:text-slate-900">
              My Account &amp; Wallet
            </button>
            <button type="button" onClick={() => handleNavigate('terms')} className="hover:text-slate-900">
              Terms &amp; Conditions
            </button>
            <button type="button" onClick={() => handleNavigate('sheets')} className="hover:text-slate-900">
              Google Sheets
            </button>
            <button type="button" onClick={() => handleNavigate('gateway')} className="hover:text-slate-900">
              API &amp; Gateway
            </button>
          </div>
        </div>
      </footer>
      <Analytics />
    </div>
  );
}
