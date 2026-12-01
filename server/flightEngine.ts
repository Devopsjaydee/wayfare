import crypto from 'crypto';
import type {
  Airport,
  CabinClass,
  FareOption,
  FlightOffer,
  FlightSegment,
  SeatInfo,
} from '../shared/types.ts';
import { findAirportByCode, US_AIRLINES, US_AIRPORTS } from './airports.ts';

const AIRCRAFT_POOL = [
  'Airbus A321neo',
  'Boeing 737 MAX 9',
  'Boeing 757-200',
  'Airbus A220-300',
  'Boeing 787-9 Dreamliner',
];

function haversineMiles(a: Airport, b: Airport): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 3958.8; // Earth radius in miles
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLon * sinLon;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function deterministicHash(seed: string): number {
  const hex = crypto.createHash('sha256').update(seed).digest('hex').slice(0, 8);
  return parseInt(hex, 16);
}

function formatMinutesAsHHMM(totalMinutes: number): { time: string; dayOffset: number } {
  const dayOffset = Math.floor(totalMinutes / 1440);
  const minsInDay = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(minsInDay / 60);
  const m = minsInDay % 60;
  return {
    time: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`,
    dayOffset,
  };
}

function buildFares(baseMainPrice: number, stops: number, miles: number, requestedCabin: CabinClass): FareOption[] {
  const stopDiscount = stops > 0 ? 0.86 : 1;
  const main = Math.round(baseMainPrice * stopDiscount);
  const basic = Math.max(79, Math.round(main * 0.82));
  const first = Math.round(main * 2.15);
  const baseMiles = Math.max(500, Math.round(miles));

  const fares: FareOption[] = [
    {
      id: 'basic',
      name: 'Basic Economy',
      cabin: 'economy',
      pricePerPassenger: basic,
      carryOnIncluded: true,
      checkedBagsIncluded: 0,
      seatSelectionIncluded: false,
      refundable: false,
      changeFeeWaived: false,
      milesEarned: Math.round(baseMiles * 0.5),
    },
    {
      id: 'main',
      name: 'Main Cabin',
      cabin: requestedCabin === 'premium_economy' ? 'premium_economy' : 'economy',
      pricePerPassenger: main,
      carryOnIncluded: true,
      checkedBagsIncluded: 0,
      seatSelectionIncluded: true,
      refundable: false,
      changeFeeWaived: true,
      milesEarned: baseMiles,
    },
    {
      id: 'first',
      name: 'Domestic First',
      cabin: 'first',
      pricePerPassenger: first,
      carryOnIncluded: true,
      checkedBagsIncluded: 2,
      seatSelectionIncluded: true,
      refundable: true,
      changeFeeWaived: true,
      milesEarned: Math.round(baseMiles * 2),
    },
  ];

  return fares;
}

export function searchFlights(params: {
  originCode: string;
  destinationCode: string;
  date: string;
  cabin?: CabinClass;
}): FlightOffer[] {
  const origin = findAirportByCode(params.originCode);
  const destination = findAirportByCode(params.destinationCode);

  if (!origin || !destination || origin.code === destination.code) {
    return [];
  }

  const cabin: CabinClass = params.cabin || 'economy';
  const distanceMiles = Math.max(180, haversineMiles(origin, destination));
  const nonstopMinutes = Math.round((distanceMiles / 495) * 60 + 35);
  const airlineCodes = Object.keys(US_AIRLINES);

  // Choose realistic US connecting hub that isn't origin or destination
  const hubCandidates = ['ORD', 'DFW', 'DEN', 'ATL', 'CLT', 'PHX'].filter(
    (c) => c !== origin.code && c !== destination.code
  );

  const departureSlots = [
    6 * 60 + 15,
    8 * 60 + 30,
    10 * 60 + 45,
    13 * 60 + 10,
    15 * 60 + 50,
    17 * 60 + 25,
    19 * 60 + 40,
    21 * 60 + 15,
  ];

  const offers: FlightOffer[] = [];

  for (let i = 0; i < departureSlots.length; i++) {
    const seed = `${origin.code}-${destination.code}-${params.date}-${i}`;
    const h = deterministicHash(seed);

    // Pick carrier weighted toward hub carriers when possible
    const preferredPool = Array.from(new Set([...origin.hubCarriers, ...destination.hubCarriers, ...airlineCodes]));
    const carrierCode = preferredPool[h % preferredPool.length];
    const airline = US_AIRLINES[carrierCode] || US_AIRLINES.DL;

    const isConnecting = i === 2 || i === 5 || (distanceMiles > 1800 && i === 7);
    const basePrice = Math.round(89 + distanceMiles * 0.115 + (h % 65));
    const depMins = departureSlots[i] + (h % 20);

    if (!isConnecting) {
      const depFmt = formatMinutesAsHHMM(depMins);
      const arrFmt = formatMinutesAsHHMM(depMins + nonstopMinutes);
      const flightNum = `${carrierCode}${100 + (h % 1899)}`;
      const aircraft = AIRCRAFT_POOL[h % AIRCRAFT_POOL.length];
      const fares = buildFares(basePrice, 0, distanceMiles, cabin);
      const lowestPrice =
        cabin === 'first'
          ? fares.find((f) => f.id === 'first')!.pricePerPassenger
          : fares[0].pricePerPassenger;

      offers.push({
        id: `WF-${origin.code}-${destination.code}-${params.date}-${flightNum}`,
        date: params.date,
        origin,
        destination,
        segments: [
          {
            flightNumber: flightNum,
            airline,
            origin: origin.code,
            destination: destination.code,
            departureTime: depFmt.time,
            arrivalTime: arrFmt.time,
            dayOffset: arrFmt.dayOffset,
            durationMinutes: nonstopMinutes,
            aircraft,
            terminalOrigin: `Terminal ${(h % 4) + 1}`,
            terminalDest: `Terminal ${((h >> 2) % 5) + 1}`,
          },
        ],
        stops: 0,
        totalDurationMinutes: nonstopMinutes,
        fares,
        lowestPrice,
        co2Kg: Math.round(distanceMiles * 0.145),
        seatsRemaining: 3 + (h % 14),
      });
    } else {
      const hubCode = hubCandidates[h % hubCandidates.length];
      const hubAirport = findAirportByCode(hubCode) || US_AIRPORTS[0];
      const leg1Dist = Math.max(180, haversineMiles(origin, hubAirport));
      const leg2Dist = Math.max(180, haversineMiles(hubAirport, destination));
      const leg1Mins = Math.round((leg1Dist / 485) * 60 + 30);
      const leg2Mins = Math.round((leg2Dist / 485) * 60 + 30);
      const layoverMins = 55 + (h % 50);

      const seg1Dep = formatMinutesAsHHMM(depMins);
      const seg1Arr = formatMinutesAsHHMM(depMins + leg1Mins);
      const seg2Dep = formatMinutesAsHHMM(depMins + leg1Mins + layoverMins);
      const seg2Arr = formatMinutesAsHHMM(depMins + leg1Mins + layoverMins + leg2Mins);

      const flightNum1 = `${carrierCode}${200 + (h % 1500)}`;
      const flightNum2 = `${carrierCode}${400 + ((h >> 3) % 1500)}`;
      const totalMins = leg1Mins + layoverMins + leg2Mins;
      const fares = buildFares(basePrice, 1, leg1Dist + leg2Dist, cabin);
      const lowestPrice =
        cabin === 'first'
          ? fares.find((f) => f.id === 'first')!.pricePerPassenger
          : fares[0].pricePerPassenger;

      offers.push({
        id: `WF-${origin.code}-${destination.code}-${params.date}-${flightNum1}-${flightNum2}`,
        date: params.date,
        origin,
        destination,
        segments: [
          {
            flightNumber: flightNum1,
            airline,
            origin: origin.code,
            destination: hubCode,
            departureTime: seg1Dep.time,
            arrivalTime: seg1Arr.time,
            dayOffset: seg1Arr.dayOffset,
            durationMinutes: leg1Mins,
            aircraft: AIRCRAFT_POOL[h % AIRCRAFT_POOL.length],
            terminalOrigin: `Terminal ${(h % 3) + 1}`,
            terminalDest: `Concourse B`,
          },
          {
            flightNumber: flightNum2,
            airline,
            origin: hubCode,
            destination: destination.code,
            departureTime: seg2Dep.time,
            arrivalTime: seg2Arr.time,
            dayOffset: seg2Arr.dayOffset,
            durationMinutes: leg2Mins,
            aircraft: AIRCRAFT_POOL[(h + 1) % AIRCRAFT_POOL.length],
            terminalOrigin: `Concourse B`,
            terminalDest: `Terminal ${((h >> 2) % 4) + 1}`,
          },
        ],
        stops: 1,
        layoverAirport: hubCode,
        layoverMinutes: layoverMins,
        totalDurationMinutes: totalMins,
        fares,
        lowestPrice,
        co2Kg: Math.round((leg1Dist + leg2Dist) * 0.16),
        seatsRemaining: 4 + (h % 11),
      });
    }
  }

  return offers.sort((a, b) => a.lowestPrice - b.lowestPrice);
}

export function findFlightOfferById(flightId: string): FlightOffer | undefined {
  // Flight ID format: WF-ORIG-DEST-YYYY-MM-DD-FLIGHTNUM...
  const parts = flightId.split('-');
  if (parts.length < 7 || parts[0] !== 'WF') return undefined;
  const originCode = parts[1];
  const destinationCode = parts[2];
  const date = `${parts[3]}-${parts[4]}-${parts[5]}`;
  const offers = searchFlights({ originCode, destinationCode, date });
  return offers.find((o) => o.id === flightId);
}

export function generateSeatMap(flightId: string, persistedOccupied: string[]): SeatInfo[] {
  const seedHash = deterministicHash(flightId);
  const occupiedSet = new Set(persistedOccupied);
  const seats: SeatInfo[] = [];

  // Rows 1-4: Domestic First (2-2 layout: A, B | E, F)
  const firstCols = ['A', 'B', 'E', 'F'];
  for (let row = 1; row <= 4; row++) {
    for (const col of firstCols) {
      const seatNumber = `${row}${col}`;
      const seatHash = deterministicHash(`${flightId}-${seatNumber}`);
      const isBaselineOccupied = seatHash % 5 === 0;
      seats.push({
        seatNumber,
        row,
        column: col,
        cabin: 'first',
        type: col === 'A' || col === 'F' ? 'window' : 'aisle',
        price: 85,
        isExitRow: false,
        hasPower: true,
        occupied: isBaselineOccupied || occupiedSet.has(seatNumber),
      });
    }
  }

  // Rows 6-10: Extra Legroom (3-3 layout: A, B, C | D, E, F)
  const econCols = ['A', 'B', 'C', 'D', 'E', 'F'];
  for (let row = 6; row <= 24; row++) {
    const isExtra = row <= 10 || row === 14;
    const isExitRow = row === 14;
    for (const col of econCols) {
      const seatNumber = `${row}${col}`;
      const seatHash = deterministicHash(`${flightId}-${seatNumber}`);
      const isBaselineOccupied = (seatHash + seedHash) % 4 === 0;
      const type = col === 'A' || col === 'F' ? 'window' : col === 'C' || col === 'D' ? 'aisle' : 'middle';
      seats.push({
        seatNumber,
        row,
        column: col,
        cabin: isExtra ? 'extra_legroom' : 'economy',
        type,
        price: isExtra ? 42 : type === 'middle' ? 0 : 18,
        isExitRow,
        hasPower: isExtra || row <= 18,
        occupied: isBaselineOccupied || occupiedSet.has(seatNumber),
      });
    }
  }

  return seats;
}
