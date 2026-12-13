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

/** Google Geocoding API (developers.google.com/maps/documentation/geocoding). Key stays on the server. */
const googleAnswer = z.object({
  status: z.string(),
  results: z
    .array(
      z.object({
        address_components: z.array(z.object({ long_name: z.string(), short_name: z.string(), types: z.array(z.string()) })),
      }),
    )
    .default([]),
});

const googleLookup = (apiKey: string): Geocoder['find'] => async ({ latitude, longitude }) => {
  const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
  for (const [key, value] of Object.entries({ latlng: `${latitude},${longitude}`, language: 'en', region: 'in', key: apiKey })) {
    url.searchParams.set(key, value);
  }
  let data: unknown;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
    if (!response.ok) throw failed();
    data = await response.json();
  } catch {
    throw failed();
  }
  const parsed = googleAnswer.safeParse(data);
  if (!parsed.success || parsed.data.status !== 'OK' || parsed.data.results.length === 0) throw failed();
  // The first result is the most specific. Pull each field from the component whose type matches.
  const components = parsed.data.results[0]!.address_components;
  const of = (type: string) => components.find((c) => c.types.includes(type))?.long_name ?? '';
  const streetNumber = of('street_number');
  const route = of('route');
  const area = of('sublocality_level_1') || of('sublocality') || of('neighborhood');
  const city = of('locality') || of('postal_town') || of('administrative_area_level_2');
  const pin = of('postal_code').replace(/\s/g, '');
  const state = of('administrative_area_level_1').trim().toLowerCase();
  return {
    address: [[streetNumber, route].filter(Boolean).join(' '), area].filter(Boolean).join(', ').slice(0, 300),
    city: city.slice(0, 80),
    state: STATES.find((s) => s.toLowerCase() === state) ?? '',
    pin: /^[1-9]\d{5}$/.test(pin) ? pin : '',
  };
};

export function createGeocoder({ location }: Config): Geocoder {
  switch (location.provider) {
    case 'google':
      return { available: true, find: googleLookup(location.apiKey) };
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
