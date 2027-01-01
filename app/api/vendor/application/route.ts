import { NUMBER_TAKEN_COPY } from "@/lib/partnerLink/rules";
import { numberHeldByAnother } from "@/lib/partnerLink/store";
import { db } from "@/lib/shop/server";
import { vendorClientOf } from "@/lib/vendor/clientSource";
import { VendorError, invalid } from "@/lib/vendor/errors";
import { perHour, perMinute, preflight, readJson, vendorRoute } from "@/lib/vendor/http";
import { EDITABLE_STATES, applicationIdFor, toVendorMe, vendorStateOf } from "@/lib/vendor/state";
import { applicationRef, overlayRef, remember } from "@/lib/vendor/store";
import { parseApplication } from "@/lib/vendor/validation";

export const dynamic = "force-dynamic";

type Doc = Record<string, unknown>;

// Creates or resubmits the store application. Allowed with no application yet, or while it is SUBMITTED,
// DOCUMENTS_REQUESTED or REJECTED. Locked while the team reviews it and once it is approved.
export const POST = vendorRoute({ route: "application", ip: perMinute(10), user: perHour(10) }, async ({ req, me }) => {
  const parsed = parseApplication(await readJson(req));
  if (!parsed.ok) throw invalid(parsed.error, { field: parsed.field });
  const fields = parsed.value;

  const store = db();
  const appRef = applicationRef(me.uid);
  const ovRef = overlayRef(me.uid);
  const { doc, overlay } = await store.runTransaction(async (tx) => {
    const [appSnap, ovSnap] = await tx.getAll(appRef, ovRef);
    const existing = appSnap.exists ? (appSnap.data() as Doc) : null;
    const overlay = ovSnap.exists ? (ovSnap.data() as Doc) : null;
    if (!EDITABLE_STATES.includes(vendorStateOf(existing, overlay).state)) throw new VendorError("APPLICATION_LOCKED", 409);
    if (await numberHeldByAnother(tx, "vendor", fields.contactNumber, me.uid, me.phone ?? "")) throw invalid(NUMBER_TAKEN_COPY.vendor, { field: "contactNumber" });
    const now = Date.now();
    const doc: Doc = {
      ...fields,
      applicationId: applicationIdFor(me.uid),
      applicantUid: me.uid,
      // Empty for a phone-only account (email is optional; the phone is the contact on file).
      email: me.email,
      accountPhone: me.phone,
      // Where the application was first made: vendor_app or vendor_web (label from X-Glowvai-Client, not a credential).
      source: typeof existing?.source === "string" ? existing.source : vendorClientOf(req.headers),
      status: "PENDING_APPROVAL",
      submittedAt: typeof existing?.submittedAt === "number" ? existing.submittedAt : now,
      updatedAt: now,
      isOnline: existing?.isOnline === true,
      lastSeenAt: typeof existing?.lastSeenAt === "number" ? existing.lastSeenAt : null,
    };
    // Uploaded documents and the store's pause note belong to the store, not to the form: keep them on a resubmit.
    if (existing) {
      doc.resubmittedAt = now;
      if (Array.isArray(existing.documentsSummary)) doc.documentsSummary = existing.documentsSummary;
      // A form without a map (the website) sends no pin: the store keeps the one it has.
      if (fields.coordinates === undefined && existing.coordinates) doc.coordinates = existing.coordinates;
      if (typeof existing.pauseReason === "string") doc.pauseReason = existing.pauseReason;
      if (existing.offline) doc.offline = existing.offline;
      if (typeof existing.pausedAt === "number") doc.pausedAt = existing.pausedAt;
    }
    // A full set (not merge): optional fields the vendor removed are removed from the record too.
    tx.set(appRef, doc);
    return { doc, overlay };
  });

  remember(me.uid, doc, overlay);
  return { vendor: toVendorMe(me.uid, doc, overlay) };
});

export const OPTIONS = preflight;
