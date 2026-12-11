import { NextRequest } from "next/server";
import { requirePhoneAccount, customerFrom, json, limitByIp, limitByUser, tooMany } from "@/lib/shop/server";
import { ADDRESS_ID, MAX_ADDRESSES, sortAddresses, type StoredAddress } from "@/lib/shop/addressRules";
import { listAddresses, runAddressOp } from "@/lib/shop/addressService";
import { addressRepo, newAddressId } from "@/lib/shop/addressRepo";
import { recordActivity } from "@/lib/shop/activity";
import { reverseGeocode } from "@/lib/shop/places/google";
import { pinMatchesPincode } from "@/lib/shop/places/rules";
import { parseCoordinates } from "@/lib/shop/addressRules";

// A map pin must sit in the pincode the customer typed. If Google cannot answer, the address is accepted unchecked.
async function pinProblem(body: Record<string, unknown>): Promise<string | null> {
  const c = parseCoordinates(body.coordinates);
  const typed = typeof body.pincode === "string" ? body.pincode.trim() : "";
  if (!c || !/^\d{6}$/.test(typed)) return null;
  const place = await reverseGeocode(c.latitude, c.longitude);
  const verdict = pinMatchesPincode(place ? place.pincode : null, typed);
  return verdict.ok ? null : verdict.error;
}

export const dynamic = "force-dynamic";

// The customer's saved delivery addresses (up to five, exactly one default). Stored under users/{uid}/addresses; the
// default is also written to users.address for the GlowVai admin panel. Every request is for the signed-in customer only.

const MAX_BODY_KEYS = 20;

const view = (a: StoredAddress) => ({
  id: a.id,
  label: a.label,
  recipientName: a.recipientName,
  phone: a.phone,
  fullAddress: a.fullAddress,
  city: a.city,
  pincode: a.pincode,
  landmark: a.landmark,
  coordinates: a.coordinates ?? null,
  isDefault: a.isDefault,
});

async function readBody(req: NextRequest): Promise<Record<string, unknown> | null> {
  const body = (await req.json().catch(() => null)) as unknown;
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  if (Object.keys(body).length > MAX_BODY_KEYS) return null;
  return body as Record<string, unknown>;
}

export async function GET(req: NextRequest) {
  const ipLimited = limitByIp(req, "addresses-get", 600);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const userLimited = limitByUser(customer.uid, "addresses-get", 60);
  if (userLimited) return userLimited;
  const addresses = await listAddresses(addressRepo, customer.uid);
  return json({ ok: true, max: MAX_ADDRESSES, addresses: sortAddresses(addresses).map(view) });
}

// Adds an address. The first one becomes the default; later ones can be made the default with makeDefault.
export async function POST(req: NextRequest) {
  const ipLimited = limitByIp(req, "addresses-post", 30);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const phoneGate = requirePhoneAccount(customer);
  if (phoneGate) return phoneGate;
  const userLimited = limitByUser(customer.uid, "addresses-write", 60);
  if (userLimited) return userLimited;
  if (tooMany(`addresses-write:${customer.uid}`, 60, 60 * 60 * 1000)) return json({ ok: false, error: "Too many changes. Try again later." }, 429);

  const body = await readBody(req);
  if (!body) return json({ ok: false, error: "Invalid request." }, 400);
  const pinIssue = await pinProblem(body);
  if (pinIssue) return json({ ok: false, error: pinIssue, code: "PIN_MISMATCH" }, 422);
  const outcome = await runAddressOp(addressRepo, customer.uid, { kind: "create", input: body, makeDefault: body.makeDefault === true }, Date.now(), newAddressId());
  if (!outcome.ok) return json({ ok: false, error: outcome.error }, outcome.status);
  await recordActivity(customer.uid, "address_added", Date.now());
  return json({ ok: true, addresses: outcome.addresses.map(view) });
}

// Edits an address (id in the body, any of the address fields), or makes it the default with makeDefault: true.
export async function PATCH(req: NextRequest) {
  const ipLimited = limitByIp(req, "addresses-patch", 30);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const phoneGate = requirePhoneAccount(customer);
  if (phoneGate) return phoneGate;
  const userLimited = limitByUser(customer.uid, "addresses-write", 60);
  if (userLimited) return userLimited;
  if (tooMany(`addresses-write:${customer.uid}`, 60, 60 * 60 * 1000)) return json({ ok: false, error: "Too many changes. Try again later." }, 429);

  const body = await readBody(req);
  if (!body) return json({ ok: false, error: "Invalid request." }, 400);
  const id = typeof body.id === "string" ? body.id : "";
  if (!ADDRESS_ID.test(id)) return json({ ok: false, error: "That address is not on your account." }, 404);
  const pinIssue = await pinProblem(body);
  if (pinIssue) return json({ ok: false, error: pinIssue, code: "PIN_MISMATCH" }, 422);
  const { id: _id, makeDefault, ...fields } = body;
  const outcome = await runAddressOp(
    addressRepo,
    customer.uid,
    { kind: "update", id, input: fields, makeDefault: typeof makeDefault === "boolean" ? makeDefault : undefined },
    Date.now(),
    newAddressId(),
  );
  if (!outcome.ok) return json({ ok: false, error: outcome.error }, outcome.status);
  await recordActivity(customer.uid, "address_updated", Date.now());
  return json({ ok: true, addresses: outcome.addresses.map(view) });
}

// Deletes an address (id in the body). Deleting the default promotes the most recently changed address. An order that
// already uses the address is not affected: it keeps its own copy of the delivery details.
export async function DELETE(req: NextRequest) {
  const ipLimited = limitByIp(req, "addresses-delete", 30);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const phoneGate = requirePhoneAccount(customer);
  if (phoneGate) return phoneGate;
  const userLimited = limitByUser(customer.uid, "addresses-write", 60);
  if (userLimited) return userLimited;
  if (tooMany(`addresses-write:${customer.uid}`, 60, 60 * 60 * 1000)) return json({ ok: false, error: "Too many changes. Try again later." }, 429);

  const body = await readBody(req);
  const id = typeof body?.id === "string" ? body.id : "";
  if (!ADDRESS_ID.test(id)) return json({ ok: false, error: "That address is not on your account." }, 404);
  const outcome = await runAddressOp(addressRepo, customer.uid, { kind: "delete", id }, Date.now(), newAddressId());
  if (!outcome.ok) return json({ ok: false, error: outcome.error }, outcome.status);
  await recordActivity(customer.uid, "address_removed", Date.now());
  return json({ ok: true, addresses: outcome.addresses.map(view) });
}
