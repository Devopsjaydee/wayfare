export type TripType = 'round-trip' | 'one-way';
export type CabinClass = 'economy' | 'premium_economy' | 'first';
export type FareTierId = 'basic' | 'main' | 'first';

export interface Airport {
  code: string;
  city: string;
  state: string;
  name: string;
  timezone: string;
  lat: number;
  lon: number;
  hubCarriers: string[];
}

export interface AirlineInfo {
  code: string;
  name: string;
  alliance: string;
  onTimeRate: number;
}

export interface FlightSegment {
  flightNumber: string;
  airline: AirlineInfo;
  origin: string;
  destination: string;
  departureTime: string;
  arrivalTime: string;
  dayOffset: number;
  durationMinutes: number;
  aircraft: string;
  terminalOrigin: string;
  terminalDest: string;
}

export interface FareOption {
  id: FareTierId;
  name: string;
  cabin: CabinClass;
  pricePerPassenger: number;
  carryOnIncluded: boolean;
  checkedBagsIncluded: number;
  seatSelectionIncluded: boolean;
  refundable: boolean;
  changeFeeWaived: boolean;
  milesEarned: number;
}

export interface FlightOffer {
  id: string;
  date: string;
  origin: Airport;
  destination: Airport;
  segments: FlightSegment[];
  stops: number;
  layoverAirport?: string;
  layoverMinutes?: number;
  totalDurationMinutes: number;
  fares: FareOption[];
  lowestPrice: number;
  co2Kg: number;
  seatsRemaining: number;
}

export interface SeatInfo {
  seatNumber: string;
  row: number;
  column: string;
  cabin: 'first' | 'extra_legroom' | 'economy';
  type: 'window' | 'middle' | 'aisle';
  price: number;
  isExitRow: boolean;
  hasPower: boolean;
  occupied: boolean;
}

export interface PassengerInput {
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  email: string;
  phone: string;
  knownTravelerNumber?: string;
}

export interface BaggageLineItem {
  label: string;
  bagCount: number;
  feePerBagPerDirection: number;
  directions: number;
  total: number;
}

export interface TaxBreakdown {
  baseFareTotal: number;
  discountAmount?: number;
  discountPercent?: number;
  discountLabel?: string;
  appliedCouponCode?: string;
  isRepeatCustomer?: boolean;
  seatFeesTotal: number;
  baggageFeesTotal: number;
  baggageLineItems?: BaggageLineItem[];
  extraCheckedBagsCount?: number;
  usExciseTax: number;
  tsaSecurityFee: number;
  passengerFacilityCharge: number;
  grandTotal: number;
  walletApplied?: number;
  amountDueOnCard?: number;
  rewardCashbackEstimate?: number;
}

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  walletBalance: number;
  totalRewardsEarned: number;
  createdAt: string;
  lastLoginAt?: string;
  lastSeenAt?: string;
  loginCount?: number;
}

export type PaymentGateway = 'wayfare_pay' | 'stripe';

export interface PlatformSettings {
  paymentGateway: PaymentGateway;
  updatedAt: string;
}

export interface WalletTransaction {
  id: string;
  userId: string;
  type: 'reward_cashback' | 'top_up' | 'ticket_redemption' | 'refund_credit';
  amount: number; // positive credit or negative debit
  description: string;
  pnr?: string;
  createdAt: string;
}

export interface CustomerReview {
  id: string;
  authorName: string;
  city: string;
  route: string;
  airline: string;
  headline: string;
  comment: string;
  rating: number;
  createdAt: string;
}

export interface PriceAlert {
  id: string;
  userId: string;
  originCode: string;
  destinationCode: string;
  targetPrice: number;
  currentLowestPrice: number;
  createdAt: string;
}

export interface FlightStatusInfo {
  flightNumber: string;
  airlineName: string;
  airlineCode: string;
  originCode: string;
  originCity: string;
  destinationCode: string;
  destinationCity: string;
  scheduledDeparture: string;
  estimatedDeparture: string;
  scheduledArrival: string;
  estimatedArrival: string;
  status: 'On Time' | 'Boarding' | 'Delayed 15m';
  gate: string;
  terminal: string;
  baggageClaim: string;
  aircraft: string;
}

export interface PaymentIntentRecord {
  id: string;
  userId?: string;
  status: 'requires_payment_method' | 'requires_action' | 'succeeded' | 'refunded' | 'failed';
  amount: number;
  walletApplied: number;
  amountChargedToCard: number;
  rewardEarned: number;
  currency: 'usd';
  provider: 'wayfare_pay' | 'stripe';
  outboundFlightId: string;
  returnFlightId?: string;
  fareId: FareTierId;
  passengerCount: number;
  selectedSeats: string[];
  checkedBagsCount: number;
  breakdown: TaxBreakdown;
  passengers: PassengerInput[];
  cardBrand?: string;
  cardLast4?: string;
  transactionId?: string;
  pnr?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BookingRecord {
  pnr: string;
  userId?: string;
  eTicketNumber: string;
  status: 'CONFIRMED' | 'CHECKED_IN' | 'CANCELLED' | 'REFUNDED';
  tripType: TripType;
  outboundFlight: FlightOffer;
  returnFlight?: FlightOffer;
  fareTier: FareTierId;
  fareName: string;
  passengers: PassengerInput[];
  selectedSeatsOutbound: string[];
  selectedSeatsReturn: string[];
  checkedBagsCount: number;
  breakdown: TaxBreakdown;
  walletApplied: number;
  amountChargedToCard: number;
  rewardEarned: number;
  paymentIntentId: string;
  transactionId: string;
  cardBrand: string;
  cardLast4: string;
  boardingGroup?: string;
  gate?: string;
  createdAt: string;
  checkedInAt?: string;
  cancelledAt?: string;
}

export interface WebhookEventRecord {
  id: string;
  type:
    | 'payment_intent.created'
    | 'payment_intent.succeeded'
    | 'booking.ticketed'
    | 'booking.checked_in'
    | 'charge.refunded'
    | 'wallet.reward_credited';
  signature: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface NewsletterSubscriberRecord {
  id: string;
  email: string;
  dealsAlert: boolean;
  travelUpdates: boolean;
  googleSheetSynced: boolean;
  googleSheetId?: string;
  createdAt: string;
}
