import { db } from "@/lib/shop/server";
import { VendorError, invalid } from "@/lib/vendor/errors";
import { MAX_DOC_BODY_BYTES, parseDocumentUpload, requestFulfilled, summaryOf, withDocument } from "@/lib/vendor/documents";
import { perHour, perMinute, preflight, readJson, vendorRoute } from "@/lib/vendor/http";
import { decisionAt, vendorStateOf } from "@/lib/vendor/state";
import { applicationRef, loadVendor, patchCachedApplication } from "@/lib/vendor/store";

export const dynamic = "force-dynamic";

type Doc = Record<string, unknown>;

const OPEN_STATES = ["SUBMITTED", "UNDER_REVIEW", "DOCUMENTS_REQUESTED", "REJECTED", "APPROVED_ACTIVE", "APPROVED_PAUSED"];

// The KYC documents this store has uploaded (names, sizes and times only: the file itself is never sent back).
export const GET = vendorRoute({ route: "documents-get", ip: perMinute(600), user: perMinute(30) }, async ({ me }) => {
  const record = await loadVendor(me.uid);
  if (!record.app) return { documents: [], requested: [] };
  const s = vendorStateOf(record.app, record.overlay);
  return { documents: summaryOf(record.app), requested: s.requestedDocuments ?? [] };
});

// Uploads one document (JPG, PNG, WebP or PDF, up to 300 KB) as a data URL in a subcollection. Suspended stores are read-only.
export const POST = vendorRoute({ route: "documents-post", ip: perMinute(20), user: perHour(20) }, async ({ req, me }) => {
  const now = Date.now();
  const parsed = parseDocumentUpload(await readJson(req, MAX_DOC_BODY_BYTES), now);
  if (!parsed.ok) throw invalid(parsed.error, { field: parsed.field });
  const { dataUrl, ...summary } = parsed.value;

  const appRef = applicationRef(me.uid);
  const docRef = appRef.collection("documents").doc(summary.key);
  const store = db();
  const result = await store.runTransaction(async (tx) => {
    const [appSnap, ovSnap] = await tx.getAll(appRef, store.collection("admin_vendors").doc(appRef.id));
    const app = appSnap.exists ? (appSnap.data() as Doc) : null;
    if (!app) throw new VendorError("INVALID_STATE", 409, "Send your store application first, then add documents.");
    const overlay = ovSnap.exists ? (ovSnap.data() as Doc) : null;
    const s = vendorStateOf(app, overlay);
    if (!OPEN_STATES.includes(s.state)) throw new VendorError("APPLICATION_LOCKED", 409, "Documents cannot be changed for this account.");
    const list = withDocument(summaryOf(app), summary);
    const patch: Doc = { documentsSummary: list, updatedAt: now };
    // Everything the team asked for is now uploaded: send the application back to the review queue.
    if (s.state === "DOCUMENTS_REQUESTED" && requestFulfilled(s.requestedDocuments ?? [], list, decisionAt(overlay ?? {}))) patch.resubmittedAt = now;
    tx.set(docRef, { ...summary, dataUrl });
    tx.update(appRef, patch);
    return { list, patch, resubmitted: patch.resubmittedAt === now };
  });
  patchCachedApplication(me.uid, result.patch);
  return { documents: result.list, resubmitted: result.resubmitted };
});

export const OPTIONS = preflight;
