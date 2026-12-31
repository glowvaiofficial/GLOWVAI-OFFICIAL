import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { requirePhoneAccount, customerFrom, db, indianMobile, json, limitByIp, limitByUser, text, tooMany } from "@/lib/shop/server";
import { recordActivity } from "@/lib/shop/activity";
import { clientSourceOf } from "@/lib/shop/clientSource";
import { DEFAULT_LANGUAGE, birthdayFrom, nextConsents, validateProfileInput, type ActivityType } from "@/lib/shop/settings/rules";
import { noteDeviceSighting } from "@/lib/shop/privacy/sightings";
import { PROFILE_OVERLAY_COLLECTION, effectiveProfile } from "@/lib/shop/profileOverlay";
import { consentDate, nationalPhone, phoneChangeAllowed, storedPhone as phoneForStorage } from "@/lib/shop/account/rules";

export const dynamic = "force-dynamic";

// The customer's own profile, stored in users/{uid} with the field names the GlowVai admin panel reads
// (Customer Management). The phone number is recorded as given; it is not verified until SMS sign-in is connected.
export async function GET(req: NextRequest) {
  const ipLimited = limitByIp(req, "profile-get", 600);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const userLimited = limitByUser(customer.uid, "profile-get", 60);
  if (userLimited) return userLimited;
  await noteDeviceSighting(req, customer.uid);
  const [snap, overlaySnap] = await db().getAll(db().collection("users").doc(customer.uid), db().collection(PROFILE_OVERLAY_COLLECTION).doc(customer.uid));
  const d = snap.data() ?? {};
  // Name, email and address as staff corrected them (overlay first), so this screen and the app agree with the admin.
  const effective = effectiveProfile(d, overlaySnap.data());
  const consents = (d.consents ?? {}) as Record<string, unknown>;
  return json({
    ok: true,
    profile: snap.exists
      ? {
          name: effective.name,
          // The screens and the app show and edit the 10-digit number; the stored form is +91XXXXXXXXXX.
          phone: nationalPhone(d.phone) || (typeof d.phone === "string" ? d.phone : ""),
          phoneVerified: d.phoneVerified === true,
          email: effective.email,
          address: effective.address,
          marketingOptIn: consents.marketing === true,
          analyticsOptIn: consents.analytics === true,
          marketingAt: consentDate(consents.marketingAt, consents.marketingUpdatedAt),
          analyticsAt: consentDate(consents.analyticsAt, consents.analyticsUpdatedAt),
          language: typeof d.language === "string" ? d.language : DEFAULT_LANGUAGE,
          // Set once through /api/shop/profile/birthday.
          birthday: birthdayFrom(d.birthday),
        }
      : null,
  });
}

export async function POST(req: NextRequest) {
  const ipLimited = limitByIp(req, "profile-post", 20);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const phoneGate = requirePhoneAccount(customer);
  if (phoneGate) return phoneGate;
  if (tooMany(`profile:${customer.uid}`, 20, 60 * 60 * 1000)) return json({ ok: false, error: "Too many changes. Try again later." }, 429);

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ ok: false, error: "Invalid request." }, 400);
  const checked = validateProfileInput(body);
  if (!checked.ok) return json({ ok: false, error: checked.error, field: checked.field }, 400);
  const input = checked.value;

  const ref = db().collection("users").doc(customer.uid);
  const overlayRef = db().collection(PROFILE_OVERLAY_COLLECTION).doc(customer.uid);
  const now = Date.now();
  let changed: ActivityType[] = [];
  // Set when a verified number would change: nothing is written, and the route answers 400.
  let phoneLocked = false;
  await db().runTransaction(async (tx) => {
    // Reset on every attempt: Firestore may run this callback again after a conflict.
    changed = [];
    phoneLocked = false;
    const existing = await tx.get(ref);
    const overlayDoc = await tx.get(overlayRef);
    const before = (existing.data() ?? {}) as Record<string, unknown>;
    const storedPhone = typeof before.phone === "string" ? before.phone : "";
    const verifiedPhone = before.phoneVerified === true;
    if (!phoneChangeAllowed(verifiedPhone, storedPhone, input.phone)) {
      phoneLocked = true;
      return;
    }
    const prevConsents = (before.consents ?? {}) as Record<string, unknown>;
    const consents = nextConsents(
      {
        marketing: prevConsents.marketing === true,
        analytics: prevConsents.analytics === true,
        marketingAt: consentDate(prevConsents.marketingAt, prevConsents.marketingUpdatedAt),
        analyticsAt: consentDate(prevConsents.analyticsAt, prevConsents.analyticsUpdatedAt),
      },
      { marketing: input.marketing, analytics: input.analytics },
      now,
    );
    const prevEmail = typeof before.email === "string" ? before.email : "";
    // A verified number keeps its stored form (+91...); only an unverified one is replaced by what the form sends.
    const phoneToStore = verifiedPhone && storedPhone ? storedPhone : phoneForStorage(input.phone);
    if (indianMobile(storedPhone) !== indianMobile(phoneToStore) && existing.exists) changed.push("phone_updated");
    if (prevEmail !== input.email && existing.exists) changed.push("email_updated");
    if (
      prevConsents.marketing !== consents.marketing ||
      prevConsents.analytics !== consents.analytics
    ) {
      changed.push("consent_updated");
    }
    if (changed.length === 0) changed.push("profile_updated");

    tx.set(
      ref,
      {
        uid: customer.uid,
        name: input.name,
        phone: phoneToStore,
        email: input.email || FieldValue.delete(),
        // The address is only written when the request carries one. A save without it keeps the stored address.
        ...(input.address ? { address: input.address } : {}),
        // Both date names are written: marketingAt (this route, the app) and marketingUpdatedAt (the privacy centre).
        consents: {
          marketing: consents.marketing,
          analytics: consents.analytics,
          marketingAt: consents.marketingAt,
          analyticsAt: consents.analyticsAt,
          marketingUpdatedAt: consents.marketingAt,
          analyticsUpdatedAt: consents.analyticsAt,
        },
        consentTimestamp: now,
        // Switching "Offers and news" off here (app builds up to 308) also switches the messages off.
        ...(prevConsents.marketing === true && !consents.marketing ? { notificationPrefs: { offers: false } } : {}),
        onboardingCompleted: true,
        // The source is set once, by whichever client created the account. A later save keeps it.
        ...(typeof before.source === "string" && before.source ? {} : { source: clientSourceOf(req.headers) }),
        role: "customer",
        lastActiveAt: now,
        updatedAt: now,
        ...(existing.exists ? {} : { createdAt: now, language: DEFAULT_LANGUAGE }),
      },
      { merge: true },
    );
    // The customer's own save replaces the staff correction for the fields it carries (see lib/shop/profileOverlay.ts).
    if (overlayDoc.exists) {
      const od = overlayDoc.data() ?? {};
      const clear: Record<string, unknown> = {};
      for (const f of input.address ? ["name", "email", "address", "city"] : ["name", "email"]) if (f in od) clear[f] = FieldValue.delete();
      if (Object.keys(clear).length > 0) tx.update(overlayRef, clear);
    }
  });
  if (phoneLocked) {
    return json({ ok: false, error: "Your mobile number is verified. To change it, sign in with the new number.", field: "phone" }, 400);
  }
  for (const type of [...new Set(changed)]) await recordActivity(customer.uid, type, now);
  return json({ ok: true });
}
