import { db } from "@/lib/shop/server";
import { MAX_DOC_BODY_BYTES, parseDocumentUpload, requestFulfilled, summaryOf, withDocument } from "@/lib/rider/application";
import { RiderError } from "@/lib/rider/errors";
import { riderRoute } from "@/lib/rider/http";
import { riderStateOf } from "@/lib/rider/state";
import { applicationRef, loadRider, loadRiderTx, type Doc } from "@/lib/rider/store";
import { decisionAt } from "@/lib/vendor/state";

export const dynamic = "force-dynamic";

const OPEN_STATES = ["SUBMITTED", "NO_APPLICATION", "UNDER_REVIEW", "DOCUMENTS_REQUESTED", "REJECTED", "APPROVED"];

// The documents this rider uploaded (names, sizes and times only: the file itself is never sent back).
export const GET = riderRoute(
  { route: "documents-get", write: false, auth: false, identity: true, shared: true, ip: { max: 60, windowMs: 60_000 }, partner: { max: 30, windowMs: 60_000 } },
  async ({ me }) => {
    const { app, overlay } = await loadRider(me!.uid);
    if (!app) return { body: { documents: [], requested: [] } };
    return { body: { documents: summaryOf(app), requested: riderStateOf(app, overlay).requestedDocuments ?? [] } };
  },
);

// Uploads one document (JPG, PNG, WebP or PDF, up to 300 KB) as a data URL in a subcollection of the application. Never public.
export const POST = riderRoute(
  { route: "documents-post", write: true, auth: false, identity: true, shared: true, maxBody: MAX_DOC_BODY_BYTES, ip: { max: 20, windowMs: 60_000 }, partner: { max: 20, windowMs: 3_600_000 } },
  async ({ me, body }) => {
    const now = Date.now();
    const parsed = parseDocumentUpload(body, now);
    if (!parsed.ok) throw new RiderError("INVALID_INPUT", 400, parsed.error);
    const { dataUrl, ...summary } = parsed.value;
    const appRef = applicationRef(me!.uid);
    const docRef = appRef.collection("documents").doc(summary.key);
    const result = await db().runTransaction(async (tx) => {
      const { app, overlay } = await loadRiderTx(tx, me!.uid);
      const s = riderStateOf(app, overlay);
      // Before the form is sent the document goes on a draft record, which is not an application yet.
      const first = app === null;
      if (!OPEN_STATES.includes(s.state)) throw new RiderError("APPLICATION_LOCKED", 409, "Documents cannot be changed for this account.");
      const list = withDocument(summaryOf(app), summary);
      const patch: Doc = { documentsSummary: list, updatedAt: now };
      // Everything the team asked for is now uploaded: send the application back to the review queue.
      if (s.state === "DOCUMENTS_REQUESTED" && requestFulfilled(s.requestedDocuments ?? [], list, decisionAt(overlay ?? {}))) patch.resubmittedAt = now;
      tx.set(docRef, { ...summary, dataUrl });
      if (first) tx.set(appRef, { ...patch, draft: true, applicantUid: me!.uid, applicationId: me!.applicationId, email: me!.email });
      else tx.update(appRef, patch);
      return { list, resubmitted: patch.resubmittedAt === now };
    });
    return { body: { documents: result.list, resubmitted: result.resubmitted } };
  },
);
