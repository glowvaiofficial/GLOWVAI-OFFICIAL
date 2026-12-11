// Rules for the delivery pin screens. The address text itself comes from the shop's own routes
// (GET /api/shop/places/reverse and /api/shop/places/search), which ask Google; nothing here calls a map service.

/** Wait this long after the customer stops typing or moving the pin before asking the server. */
export const SEARCH_DEBOUNCE_MS = 500;

/** One place as the shop routes return it (lib/shop/places/rules.ts Place). */
export interface ServerPlace {
  line1: string;
  area: string;
  landmark: string;
  city: string;
  state: string;
  pincode: string;
  lat: number;
  lng: number;
  formatted: string;
}

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** A server place, or null when the value is not one (missing or non-finite point, nothing to show). */
export function parseServerPlace(raw: unknown): ServerPlace | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  const lat = Number(p.lat);
  const lng = Number(p.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const place: ServerPlace = {
    line1: text(p.line1),
    area: text(p.area),
    landmark: text(p.landmark),
    city: text(p.city),
    state: text(p.state),
    pincode: /^\d{6}$/.test(text(p.pincode)) ? text(p.pincode) : '',
    lat,
    lng,
    formatted: text(p.formatted),
  };
  return place.formatted || place.line1 || place.area || place.city ? place : null;
}

/** The "Area and street" text for a place: its own one-line address, else the parts joined. */
export function addressText(place: ServerPlace): string {
  if (place.formatted) return place.formatted;
  return [place.line1, place.area, place.city].filter(Boolean).join(', ');
}

export interface AddressFields {
  address: string;
  landmark: string;
  city: string;
  pincode: string;
}

/** Only the fields the customer has left empty (or has not edited since the last lookup). Typed values are kept. */
export function fillUntouched(current: AddressFields, edited: Partial<Record<keyof AddressFields, boolean>>, place: ServerPlace): Partial<AddressFields> {
  const out: Partial<AddressFields> = {};
  const free = (k: keyof AddressFields) => !edited[k] || !current[k].trim();
  if (free('address')) {
    const a = addressText(place);
    if (a) out.address = a;
  }
  if (free('landmark') && place.landmark) out.landmark = place.landmark;
  if (free('city') && place.city) out.city = place.city;
  if (free('pincode') && place.pincode) out.pincode = place.pincode;
  return out;
}

/** Metres between two points. */
export function metersBetween(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const MAP_UNAVAILABLE_TEXT = 'The map could not load. Type your address and pincode below instead.';
export const NO_ADDRESS_TEXT = 'We could not find an address for this pin. Type it in below.';
