// A profile correction made by staff in the admin console (Customers, Correct profile) is saved on the
// admin_customers/{uid} overlay (name, email, city, address as text), never on users/{uid}. The customer's profile and the
// order snapshot show the corrected value: overlay first, then the stored profile. Rule for a later edit by the customer:
// saving the profile writes the customer's values to users/{uid} and removes the overlay fields they replaced
// (name and email always; address and city when the request carries an address), so the customer's newest word wins.
// Pure: no Firebase, so the profile route, the order and the tests use the same rule.

export const PROFILE_OVERLAY_COLLECTION = "admin_customers";

type Doc = Record<string, unknown> | null | undefined;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const str = (v: unknown) => (typeof v === "string" ? v : "");

export interface EffectiveProfile {
  name: string;
  email: string;
  // The stored address object with the staff correction on top, or null when there is neither.
  address: Record<string, unknown> | null;
}

export function effectiveProfile(user: Doc, overlay: Doc): EffectiveProfile {
  const u = user ?? {};
  const o = overlay ?? {};
  const name = str(o.name).trim().length >= 2 && str(o.name).trim().length <= 80 ? str(o.name).trim() : str(u.name);
  // An empty corrected email is a real correction (staff removed it); anything non-empty must look like an email.
  const email = typeof o.email === "string" && (o.email.trim() === "" || EMAIL.test(o.email.trim())) ? o.email.trim() : str(u.email);
  const base = u.address && typeof u.address === "object" && !Array.isArray(u.address) ? (u.address as Record<string, unknown>) : typeof u.address === "string" && u.address ? { fullAddress: u.address } : null;
  const fixedAddress = str(o.address).trim().slice(0, 300);
  const fixedCity = str(o.city).trim().slice(0, 60);
  let address: Record<string, unknown> | null = base ? { ...base } : null;
  if (fixedAddress || fixedCity) {
    address = address ?? { fullAddress: "", city: "", pincode: "", landmark: "" };
    if (fixedAddress) address.fullAddress = fixedAddress;
    if (fixedCity) address.city = fixedCity;
  }
  return { name, email, address };
}
