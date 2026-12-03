import { z } from 'zod';
import type { Config } from '../../config/config.js';
import { AppError } from '../../http/errors.js';
import { STATES } from '../customers/address.js';

export interface Place {
  address: string;
  city: string;
  state: string;
  pin: string;
}

/** Finds the address of a position. Positions are neither stored nor logged. */
export interface Geocoder {
  available: boolean;
  find: (position: { latitude: number; longitude: number }) => Promise<Place>;
}

const answer = z.object({
  address: z.object({
    house_number: z.string(), road: z.string(), neighbourhood: z.string(), suburb: z.string(),
    city: z.string(), town: z.string(), village: z.string(), state: z.string(), postcode: z.string(),
  }).partial(),
});

const failed = () => new AppError(503, 'LOCATION_UNAVAILABLE', 'Your location could not be looked up. Please type the address');

/** A service with the reverse lookup of Nominatim (nominatim.org/release-docs/latest/api/Reverse). */
const lookup = (base: string): Geocoder['find'] => async ({ latitude, longitude }) => {
  const url = new URL(base);
  for (const [key, value] of Object.entries({ format: 'jsonv2', addressdetails: '1', lat: String(latitude), lon: String(longitude) })) {
    url.searchParams.set(key, value);
  }
  let data: unknown;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5_000), headers: { 'User-Agent': 'online-store', 'Accept-Language': 'en' } });
    if (!response.ok) throw failed();
    data = await response.json();
  } catch {
    // The cause can hold the position.
    throw failed();
  }
  const parsed = answer.safeParse(data);
  if (!parsed.success) throw failed();
  const a = parsed.data.address;
  const street = [a.house_number, a.road].filter(Boolean).join(' ');
  const pin = a.postcode?.replace(/\s/g, '') ?? '';
  const state = a.state?.trim().toLowerCase();
  return {
    address: [street, a.neighbourhood, a.suburb].filter(Boolean).join(', ').slice(0, 300),
    city: (a.city ?? a.town ?? a.village ?? '').slice(0, 80),
    // Only what the address form accepts.
    state: STATES.find((s) => s.toLowerCase() === state) ?? '',
    pin: /^[1-9]\d{5}$/.test(pin) ? pin : '',
  };
};

export function createGeocoder({ location }: Config): Geocoder {
  switch (location.provider) {
    case 'url':
      return { available: true, find: lookup(location.url) };
    case 'mock':
      return {
        available: true,
        find: () => Promise.resolve({ address: '1 Sample Road, Sample Area', city: 'Hyderabad', state: 'Telangana', pin: '500001' }),
      };
    case 'none':
      return { available: false, find: () => Promise.reject(failed()) };
  }
}
