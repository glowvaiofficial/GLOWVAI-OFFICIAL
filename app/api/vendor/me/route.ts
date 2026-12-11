import { loadVendor, meOf } from "@/lib/vendor/store";
import { perMinute, preflight, vendorRoute } from "@/lib/vendor/http";
import { linkedPhoneLast4 } from "@/lib/partnerLink/store";

export const dynamic = "force-dynamic";

// The signed-in vendor account and its store state. Works before the email is verified, so the app can say so. email is "" for a phone-only account, phone is "" for an email-only one.
export const GET = vendorRoute({ route: "me", ip: perMinute(600), user: perMinute(60), allowUnverified: true }, async ({ me }) => {
  const record = await loadVendor(me.uid);
  // linkedPhoneLast4: a phone number linked through /api/partner-link/link (an email account that signs in by that number too).
  const linkedLast4 = me.phone ? "" : await linkedPhoneLast4("vendor", me.uid);
  return { account: { uid: me.uid, email: me.email, phone: me.phone, emailVerified: me.emailVerified, verified: me.verified, ...(linkedLast4 ? { linkedPhoneLast4: linkedLast4 } : {}) }, vendor: meOf(record) };
});

export const OPTIONS = preflight;
