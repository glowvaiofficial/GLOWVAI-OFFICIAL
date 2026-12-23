// Delivery minutes are known only for the listed areas (data/serviceability.ts), all in the 520 pincode district. This
// decides nothing about whether we deliver: it only stops an estimate for one city being shown in another that has a
// street of the same name.
import type { ServiceArea } from '../../../data/serviceability';
import { DELIVERY_ETA_MINUTES } from '../../../../lib/shop/delivery';

/** Minutes for the listed area named in the address, when the pincode is in that area's district (its first three digits). */
export const etaMinutesFor = (text: string, pincode: string, areas: readonly ServiceArea[]): number | undefined => {
  const haystack = text.toLowerCase();
  // Longest name first, matched by name inside the address text.
  return [...areas]
    .sort((a, b) => b.name.length - a.name.length)
    .find((area) => area.quickCommerceAvailable && area.pincode.slice(0, 3) === pincode.trim().slice(0, 3) && haystack.includes(area.name.split(',')[0].toLowerCase()))
    ?.estimatedMinutes;
};

/** Minutes for an address in no listed area. 0 (no estimate shown) where none is known. */
export const defaultEtaMinutes = (pincode: string): number => (pincode.trim().startsWith('520') ? DELIVERY_ETA_MINUTES : 0);
