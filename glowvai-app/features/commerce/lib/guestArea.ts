// The delivery area a visitor without an account picked, kept on the device only. It is an area and a pincode, never a
// named address: it has no street, so checkout still asks for a real saved address. Pure parsing and building here;
// the storage calls take the storage object, so the rules are tested without a browser.
import type { Address } from '../../../types';
import { isValidPincode } from './areaCheck';
import { defaultEtaMinutes } from './deliveryEta';

export const GUEST_AREA_KEY = 'glowvai_guest_area_v1';
export const GUEST_AREA_ID = 'guest-area';

export interface GuestArea {
  area: string;
  pincode: string;
  city?: string;
}

// The short area name shown in the header: the first part of the typed address.
export function areaNameOf(text: string): string {
  return text.split(',')[0].replace(/\s+/g, ' ').trim().slice(0, 60);
}

export function parseGuestArea(raw: string | null): GuestArea | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<GuestArea>;
    const area = typeof v.area === 'string' ? areaNameOf(v.area) : '';
    const pincode = typeof v.pincode === 'string' ? v.pincode.trim() : '';
    if (!area || !isValidPincode(pincode)) return null;
    // Areas saved before other cities were accepted have no city: they were always in Vijayawada (520xxx).
    const city = typeof v.city === 'string' ? areaNameOf(v.city) : pincode.startsWith('520') ? 'Vijayawada' : '';
    return { area, pincode, city };
  } catch {
    return null;
  }
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

export function readGuestArea(storage: StorageLike | undefined = safeStorage()): GuestArea | null {
  try {
    return parseGuestArea(storage ? storage.getItem(GUEST_AREA_KEY) : null);
  } catch {
    return null;
  }
}

export function saveGuestArea(value: GuestArea, storage: StorageLike | undefined = safeStorage()): void {
  try {
    storage?.setItem(GUEST_AREA_KEY, JSON.stringify({ area: areaNameOf(value.area), pincode: value.pincode.trim(), city: areaNameOf(value.city ?? '') }));
  } catch {
    // Storage blocked: the area is kept for this visit only.
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

// The header address for a guest area. No street on purpose (see above).
export function guestAreaAddress(value: GuestArea): Address {
  return {
    id: GUEST_AREA_ID,
    label: 'Other',
    street: '',
    area: value.area,
    city: value.city ?? '',
    pincode: value.pincode,
    serviceable: isValidPincode(value.pincode),
    deliveryMinutes: defaultEtaMinutes(value.pincode),
    isDefault: false,
  };
}
