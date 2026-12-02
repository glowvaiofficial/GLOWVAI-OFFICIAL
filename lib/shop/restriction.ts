// Customer restriction, set by staff in the admin console (Customers, Restrict). The console keeps it as `restricted` on
// the admin_customers/{uid} overlay (only fields staff changed are saved there) and also reads `restricted` from users/{uid}.
// A saved overlay value (true or false) wins, so lifting a restriction in the console takes effect even when the user
// record still says true. Pure: no Firebase, so the order check and the tests use the same rule.

export const RESTRICTED_COLLECTION = "admin_customers";

export const RESTRICTED_MESSAGE = "Orders are paused on this account. Please contact GlowVai support for help.";

type Doc = Record<string, unknown> | null | undefined;

export function isCustomerRestricted(user: Doc, overlay: Doc): boolean {
  if (overlay && typeof overlay.restricted === "boolean") return overlay.restricted;
  return user?.restricted === true;
}
