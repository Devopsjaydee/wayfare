import type { AirlineInfo, Airport } from '../shared/types.ts';

export const US_AIRPORTS: Airport[] = [
  { code: 'JFK', city: 'New York', state: 'NY', name: 'John F. Kennedy International Airport', timezone: 'America/New_York', lat: 40.6413, lon: -73.7781, hubCarriers: ['DL', 'B6', 'AA'] },
  { code: 'LGA', city: 'New York', state: 'NY', name: 'LaGuardia Airport', timezone: 'America/New_York', lat: 40.7769, lon: -73.8740, hubCarriers: ['DL', 'AA'] },
  { code: 'EWR', city: 'Newark', state: 'NJ', name: 'Newark Liberty International Airport', timezone: 'America/New_York', lat: 40.6895, lon: -74.1745, hubCarriers: ['UA'] },
  { code: 'LAX', city: 'Los Angeles', state: 'CA', name: 'Los Angeles International Airport', timezone: 'America/Los_Angeles', lat: 33.9416, lon: -118.4085, hubCarriers: ['DL', 'UA', 'AA', 'AS'] },
  { code: 'SFO', city: 'San Francisco', state: 'CA', name: 'San Francisco International Airport', timezone: 'America/Los_Angeles', lat: 37.6213, lon: -122.3790, hubCarriers: ['UA', 'AS'] },
  { code: 'ORD', city: 'Chicago', state: 'IL', name: "O'Hare International Airport", timezone: 'America/Chicago', lat: 41.9742, lon: -87.9073, hubCarriers: ['UA', 'AA'] },
  { code: 'MDW', city: 'Chicago', state: 'IL', name: 'Midway International Airport', timezone: 'America/Chicago', lat: 41.7868, lon: -87.7522, hubCarriers: ['WN'] },
  { code: 'ATL', city: 'Atlanta', state: 'GA', name: 'Hartsfield-Jackson Atlanta International Airport', timezone: 'America/New_York', lat: 33.6407, lon: -84.4277, hubCarriers: ['DL'] },
  { code: 'DFW', city: 'Dallas', state: 'TX', name: 'Dallas Fort Worth International Airport', timezone: 'America/Chicago', lat: 32.8998, lon: -97.0403, hubCarriers: ['AA'] },
  { code: 'DEN', city: 'Denver', state: 'CO', name: 'Denver International Airport', timezone: 'America/Denver', lat: 39.8561, lon: -104.6737, hubCarriers: ['UA', 'WN'] },
  { code: 'SEA', city: 'Seattle', state: 'WA', name: 'Seattle-Tacoma International Airport', timezone: 'America/Los_Angeles', lat: 47.4502, lon: -122.3088, hubCarriers: ['AS', 'DL'] },
  { code: 'MIA', city: 'Miami', state: 'FL', name: 'Miami International Airport', timezone: 'America/New_York', lat: 25.7959, lon: -80.2870, hubCarriers: ['AA'] },
  { code: 'MCO', city: 'Orlando', state: 'FL', name: 'Orlando International Airport', timezone: 'America/New_York', lat: 28.4312, lon: -81.3081, hubCarriers: ['B6', 'WN'] },
  { code: 'BOS', city: 'Boston', state: 'MA', name: 'Boston Logan International Airport', timezone: 'America/New_York', lat: 42.3656, lon: -71.0096, hubCarriers: ['B6', 'DL'] },
  { code: 'LAS', city: 'Las Vegas', state: 'NV', name: 'Harry Reid International Airport', timezone: 'America/Los_Angeles', lat: 36.0840, lon: -115.1537, hubCarriers: ['WN'] },
  { code: 'PHX', city: 'Phoenix', state: 'AZ', name: 'Phoenix Sky Harbor International Airport', timezone: 'America/Phoenix', lat: 33.4373, lon: -112.0078, hubCarriers: ['AA', 'WN'] },
  { code: 'CLT', city: 'Charlotte', state: 'NC', name: 'Charlotte Douglas International Airport', timezone: 'America/New_York', lat: 35.2144, lon: -80.9473, hubCarriers: ['AA'] },
  { code: 'DCA', city: 'Washington', state: 'DC', name: 'Ronald Reagan Washington National Airport', timezone: 'America/New_York', lat: 38.8512, lon: -77.0402, hubCarriers: ['AA'] },
  { code: 'IAD', city: 'Washington', state: 'VA', name: 'Washington Dulles International Airport', timezone: 'America/New_York', lat: 38.9531, lon: -77.4565, hubCarriers: ['UA'] },
  { code: 'AUS', city: 'Austin', state: 'TX', name: 'Austin-Bergstrom International Airport', timezone: 'America/Chicago', lat: 30.1975, lon: -97.6664, hubCarriers: ['WN', 'DL'] },
  { code: 'BNA', city: 'Nashville', state: 'TN', name: 'Nashville International Airport', timezone: 'America/Chicago', lat: 36.1263, lon: -86.6774, hubCarriers: ['WN'] },
  { code: 'SAN', city: 'San Diego', state: 'CA', name: 'San Diego International Airport', timezone: 'America/Los_Angeles', lat: 32.7338, lon: -117.1933, hubCarriers: ['AS', 'WN'] },
  { code: 'MSP', city: 'Minneapolis', state: 'MN', name: 'Minneapolis-Saint Paul International Airport', timezone: 'America/Chicago', lat: 44.8848, lon: -93.2223, hubCarriers: ['DL'] },
  { code: 'DTW', city: 'Detroit', state: 'MI', name: 'Detroit Metropolitan Wayne County Airport', timezone: 'America/New_York', lat: 42.2162, lon: -83.3554, hubCarriers: ['DL'] },
  { code: 'SLC', city: 'Salt Lake City', state: 'UT', name: 'Salt Lake City International Airport', timezone: 'America/Denver', lat: 40.7899, lon: -111.9791, hubCarriers: ['DL'] },
  { code: 'HNL', city: 'Honolulu', state: 'HI', name: 'Daniel K. Inouye International Airport', timezone: 'Pacific/Honolulu', lat: 21.3187, lon: -157.9225, hubCarriers: ['AS', 'UA'] },
  // Worldwide International Hubs
  { code: 'LHR', city: 'London', state: 'UK', name: 'London Heathrow Airport', timezone: 'Europe/London', lat: 51.4700, lon: -0.4543, hubCarriers: ['BA', 'UA', 'AA', 'DL'] },
  { code: 'CDG', city: 'Paris', state: 'France', name: 'Charles de Gaulle Airport', timezone: 'Europe/Paris', lat: 49.0097, lon: 2.5479, hubCarriers: ['AF', 'DL', 'UA'] },
  { code: 'FRA', city: 'Frankfurt', state: 'Germany', name: 'Frankfurt Airport', timezone: 'Europe/Berlin', lat: 50.0379, lon: 8.5622, hubCarriers: ['UA', 'DL'] },
  { code: 'FCO', city: 'Rome', state: 'Italy', name: 'Leonardo da Vinci–Fiumicino Airport', timezone: 'Europe/Rome', lat: 41.8003, lon: 12.2389, hubCarriers: ['DL', 'AA', 'UA'] },
  { code: 'HND', city: 'Tokyo', state: 'Japan', name: 'Tokyo Haneda Airport', timezone: 'Asia/Tokyo', lat: 35.5494, lon: 139.7798, hubCarriers: ['NH', 'UA', 'DL', 'AA'] },
  { code: 'DXB', city: 'Dubai', state: 'UAE', name: 'Dubai International Airport', timezone: 'Asia/Dubai', lat: 25.2532, lon: 55.3657, hubCarriers: ['EK', 'UA'] },
  { code: 'SIN', city: 'Singapore', state: 'SG', name: 'Singapore Changi Airport', timezone: 'Asia/Singapore', lat: 1.3644, lon: 103.9915, hubCarriers: ['UA', 'NH'] },
  { code: 'YYZ', city: 'Toronto', state: 'Canada', name: 'Toronto Pearson International Airport', timezone: 'America/Toronto', lat: 43.6777, lon: -79.6248, hubCarriers: ['DL', 'AA', 'UA'] },
  { code: 'CUN', city: 'Cancun', state: 'Mexico', name: 'Cancun International Airport', timezone: 'America/Cancun', lat: 21.0365, lon: -86.8771, hubCarriers: ['AA', 'DL', 'UA', 'B6'] },
  { code: 'SYD', city: 'Sydney', state: 'Australia', name: 'Sydney Kingsford Smith Airport', timezone: 'Australia/Sydney', lat: -33.9399, lon: 151.1753, hubCarriers: ['UA', 'AA', 'DL'] },
];

export const US_AIRLINES: Record<string, AirlineInfo> = {
  DL: { code: 'DL', name: 'Delta Air Lines', alliance: 'SkyTeam', onTimeRate: 86 },
  UA: { code: 'UA', name: 'United Airlines', alliance: 'Star Alliance', onTimeRate: 83 },
  AA: { code: 'AA', name: 'American Airlines', alliance: 'oneworld', onTimeRate: 81 },
  B6: { code: 'B6', name: 'JetBlue Airways', alliance: 'Independent', onTimeRate: 79 },
  AS: { code: 'AS', name: 'Alaska Airlines', alliance: 'oneworld', onTimeRate: 85 },
  WN: { code: 'WN', name: 'Southwest Airlines', alliance: 'Independent', onTimeRate: 82 },
  BA: { code: 'BA', name: 'British Airways', alliance: 'oneworld', onTimeRate: 84 },
  AF: { code: 'AF', name: 'Air France', alliance: 'SkyTeam', onTimeRate: 83 },
  NH: { code: 'NH', name: 'ANA All Nippon', alliance: 'Star Alliance', onTimeRate: 90 },
  EK: { code: 'EK', name: 'Emirates', alliance: 'Independent', onTimeRate: 88 },
};

export function findAirportByCode(code: string): Airport | undefined {
  return US_AIRPORTS.find((a) => a.code.toUpperCase() === code.trim().toUpperCase());
}

export function searchAirports(query: string): Airport[] {
  const q = query.trim().toLowerCase();
  if (!q) return US_AIRPORTS.slice(0, 10);
  return US_AIRPORTS.filter(
    (a) =>
      a.code.toLowerCase().includes(q) ||
      a.city.toLowerCase().includes(q) ||
      a.state.toLowerCase().includes(q) ||
      a.name.toLowerCase().includes(q)
  ).slice(0, 10);
}
