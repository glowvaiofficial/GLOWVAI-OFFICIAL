import { NUMBER_TAKEN_COPY } from "@/lib/partnerLink/rules";
import { numberHeldByAnother } from "@/lib/partnerLink/store";
import { db } from "@/lib/shop/server";
import { MAX_APPLICATION_BODY_BYTES, missingDocuments, parseRiderApplication, summaryOf } from "@/lib/rider/application";
import { RiderError } from "@/lib/rider/errors";
import { riderRoute } from "@/lib/rider/http";
import { EDITABLE_STATES, riderStateOf, toRiderMe } from "@/lib/rider/state";
import { applicationRef, loadRiderTx, type Doc } from "@/lib/rider/store";

export const dynamic = "force-dynamic";

// Creates or resubmits the rider's own application. Allowed with no application yet, or while it is SUBMITTED,
// DOCUMENTS_REQUESTED or REJECTED. Locked while the team reviews it, once approved and while suspended.
export const POST = riderRoute(
  { route: "application", write: true, auth: false, identity: true, shared: true, maxBody: MAX_APPLICATION_BODY_BYTES, ip: { max: 10, windowMs: 60_000 }, partner: { max: 10, windowMs: 3_600_000 } },
  async ({ me, body }) => {
    const parsed = parseRiderApplication(body);
    if (!parsed.ok) throw new RiderError("INVALID_INPUT", 400, parsed.error);
    const fields = parsed.value;
    const { doc, overlay } = await db().runTransaction(async (tx) => {
      const { app: existing, overlay } = await loadRiderTx(tx, me!.uid);
      if (!EDITABLE_STATES.includes(riderStateOf(existing, overlay).state)) {
        throw new RiderError("APPLICATION_LOCKED", 409, "Your application is being reviewed or is already approved, so it cannot be changed now.");
      }
      if (await numberHeldByAnother(tx, "rider", fields.contactNumber, me!.uid, me!.phone ?? "")) throw new RiderError("INVALID_INPUT", 400, NUMBER_TAKEN_COPY.rider);
      const now = Date.now();
      const missing = missingDocuments(fields.licenceRequired, summaryOf(existing));
      if (missing.length > 0) throw new RiderError("DOCUMENTS_MISSING", 400, `Upload these documents first: ${missing.join(", ")}.`);
      const draft = existing?.draft === true;
      const doc: Doc = {
        ...fields,
        agreements: { ...fields.agreements, acceptedAt: Date.now() },
        applicationId: me!.applicationId,
        applicantUid: me!.uid,
        email: me!.email,
        status: "PENDING_APPROVAL",
        submittedAt: !draft && typeof existing?.submittedAt === "number" ? existing.submittedAt : now,
        updatedAt: now,
      };
      // Uploaded documents belong to the rider, not to the form: keep them on a resubmit.
      if (existing) {
        if (!draft) doc.resubmittedAt = now;
        if (Array.isArray(existing.documentsSummary)) doc.documentsSummary = existing.documentsSummary;
      }
      // A full set (not merge): optional fields the rider removed are removed from the record too.
      tx.set(applicationRef(me!.uid), doc);
      return { doc, overlay };
    });
    return { body: { rider: toRiderMe(me!.uid, doc, overlay) } };
  },
);
