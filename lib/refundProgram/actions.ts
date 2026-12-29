// What a customer does inside a running program: send a file, report a reaction, file a claim, change the reminder.
import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import {
  MAX_PHOTO_BYTES, MAX_VIDEO_BYTES, MAX_VIDEO_MS, PHOTO_TYPE, REACTION_PHOTOS, VIDEO_TYPE, isReminderMinute, isSlot, mayClaim, mayRecord, mayScan, parseClaim, parseSkin, readEnrolment, videoFlags,
  type Enrolment, type Slot,
} from "./rules";
import { AUDIT, CLAIMS, ENROLMENTS, MEDIA, changeEnrolment, paidOnline, tell } from "./store";
import type { UploadTicket } from "./media";

type Doc = Record<string, unknown>;
export type Answer = { ok: true; [k: string]: unknown } | { ok: false; status: number; code: string; error: string };
export interface Files {
  uploadTicket(enrolmentId: string, slot: Slot, day: number | null, now: number): Promise<UploadTicket>;
  storedFile(path: string): Promise<{ size: number; md5: string; contentType: string } | null>;
}

const refuse = (code: string, error: string, status = 409): Answer => ({ ok: false, status, code, error });
const GONE = refuse("NOT_FOUND", "This program was not found.", 404);
const UPLOAD_GRACE_MS = 15 * 60_000;

async function mine(store: Firestore, uid: string, id: string): Promise<Enrolment | null> {
  const snap = await store.collection(ENROLMENTS).doc(id).get();
  return snap.exists && snap.data()?.uid === uid ? readEnrolment(id, snap.data() as Doc) : null;
}

function maySend(e: Enrolment, slot: Slot, now: number): { ok: true; day: number | null } | { ok: false; code: string; error: string } {
  if (slot === "video") return mayRecord(e, now);
  if (slot === "before" || slot === "after") {
    const r = mayScan(e, slot, now);
    return r.ok ? { ok: true, day: null } : r;
  }
  return e.status === "ACTIVE" && e.reactionAt !== null ? { ok: true, day: null } : { ok: false, code: "NOT_NOW", error: "Tap Report a reaction first." };
}

const mediaId = (id: string, slot: Slot, day: number | null) => `${id}_${slot === "video" ? `d${day}` : slot}`;

/** Step 1 of sending a file: a place for it and a link that works for ten minutes. */
export async function startUpload(store: Firestore, files: Files, uid: string, id: string, body: Doc, now: number): Promise<Answer> {
  if (!isSlot(body.slot)) return refuse("BAD_REQUEST", "Choose what to send.", 400);
  const e = await mine(store, uid, id);
  if (!e) return GONE;
  const may = maySend(e, body.slot, now);
  if (!may.ok) return refuse(may.code, may.error);
  const ticket = await files.uploadTicket(id, body.slot, may.day, now);
  await store.collection(MEDIA).doc(mediaId(id, body.slot, may.day)).set({ enrolmentId: id, uid, slot: body.slot === "video" ? `d${may.day}` : body.slot, day: may.day, path: ticket.path, state: "WAITING", startedAt: now });
  return { ok: true, day: may.day, url: ticket.url, headers: ticket.headers, expiresAt: ticket.expiresAt };
}

/** Step 2: the file is there. It is looked at in the private storage, then the day (or scan) counts. */
export async function finishUpload(store: Firestore, files: Files, uid: string, id: string, body: Doc, now: number): Promise<Answer> {
  if (!isSlot(body.slot)) return refuse("BAD_REQUEST", "Choose what to send.", 400);
  const slot = body.slot;
  const e = await mine(store, uid, id);
  if (!e) return GONE;
  const day = slot === "video" ? Number(body.day) : null;
  if (slot === "video" && !Number.isInteger(day)) return refuse("BAD_REQUEST", "The day is missing.", 400);
  const ref = store.collection(MEDIA).doc(mediaId(id, slot, day));
  const media = (await ref.get()).data();
  if (!media || media.uid !== uid) return refuse("NO_UPLOAD", "Record it again.");
  if (media.state === "SAVED") return { ok: true };
  if (now - Number(media.startedAt) > UPLOAD_GRACE_MS) return refuse("TOO_LATE", "That took too long. Record it again.");
  const found = await files.storedFile(String(media.path));
  const video = slot === "video";
  if (!found) return refuse("NOT_ARRIVED", "The file did not arrive. Please try again.");
  if (found.contentType !== (video ? VIDEO_TYPE : PHOTO_TYPE) || found.size < 1000 || found.size > (video ? MAX_VIDEO_BYTES : MAX_PHOTO_BYTES)) return refuse("BAD_FILE", "That file could not be used. Please try again.");
  const durationMs = video ? Number(body.durationMs) : 0;
  if (video && !(durationMs > 0 && durationMs <= MAX_VIDEO_MS)) return refuse("BAD_FILE", "The video must be 10 seconds or less.");
  const scan = slot === "before" || slot === "after" ? parseSkin(body.scan, now) : null;
  if ((slot === "before" || slot === "after") && !scan) return refuse("BAD_REQUEST", "Take the scan again.", 400);
  // A scan from before the delivery is not a "before" picture of today, and an old one is not an "after".
  const from = slot === "before" ? e.deliveredAt : e.startAt;
  if (scan && scan.scannedAt < Math.max(from ?? 0, now - 24 * 3_600_000)) return refuse("OLD_SCAN", "Take a new scan now, so it shows your skin today.");
  const others = video ? (await store.collection(MEDIA).where("enrolmentId", "==", id).limit(100).get()).docs.filter((d) => d.id !== ref.id && d.data().state === "SAVED").map((d) => ({ md5: String(d.data().md5 ?? "") })) : [];
  const flags = video ? videoFlags({ durationMs, md5: found.md5 }, others) : [];
  // The day was decided when recording started, so a video recorded at 23:59 still counts for that day.
  const at = Number(media.startedAt);
  const saved = await changeEnrolment<Answer>(store, id, now, async (fresh, tx) => {
    const may = maySend(fresh, slot, at);
    if (!may.ok) return { result: refuse(may.code, may.error) };
    if (video && may.day !== day) return { result: refuse("WRONG_DAY", "Record today's video again.") };
    const score = scan ? { scannedAt: scan.scannedAt, skinType: scan.skinType, concerns: scan.concerns, skinScore: typeof body.skinScore === "number" && body.skinScore >= 0 && body.skinScore <= 100 ? Math.round(body.skinScore) : null } : null;
    const patch: Partial<Enrolment> = video
      ? { daysUploaded: [...fresh.daysUploaded, day as number].sort((a, b) => a - b) }
      : slot === "before" ? { beforeScan: score, startAt: now, status: "ACTIVE" } : slot === "after" ? { afterScan: score } : {};
    return { result: { ok: true }, patch, write: () => tx.update(ref, { state: "SAVED", recordedAt: at, savedAt: now, size: found.size, md5: found.md5, durationMs, flags }) };
  });
  return saved ?? GONE;
}

/** Stops the daily videos at once and tells the customer to stop using the product. */
export async function reportReaction(store: Firestore, uid: string, id: string, now: number): Promise<Answer> {
  if (!(await mine(store, uid, id))) return GONE;
  const r = await changeEnrolment<Answer>(store, id, now, async (e, tx) => {
    if (e.reactionAt !== null) return { result: { ok: true } };
    if (e.status !== "ACTIVE") return { result: refuse("NOT_ACTIVE", e.status === "BEFORE_SCAN" ? "Stop using the product now. This program has not started, because the before scan was not taken. Our team can still help you: open Help." : "This program is closed. Stop using the product, and open Help if you need us.") };
    return { result: { ok: true }, patch: { reactionAt: now }, write: () => tx.create(store.collection(AUDIT).doc(), { action: "reaction_reported", enrolmentId: id, actor: "customer", detail: "", at: now }) };
  });
  if (r?.ok) await tell(uid, id, "refund_program_reaction", "reaction");
  return r ?? GONE;
}

export async function fileClaim(store: Firestore, uid: string, id: string, body: Doc, now: number): Promise<Answer> {
  if (!(await mine(store, uid, id))) return GONE;
  const order = (await store.collection("orders").doc(id).get()).data() as Doc | undefined;
  const parsed = parseClaim(body, paidOnline(order));
  if (!parsed.ok) return refuse("BAD_REQUEST", parsed.error, 400);
  const { type, description, payout } = parsed.value;
  const r = await changeEnrolment<Answer>(store, id, now, async (e, tx, raw) => {
    const may = mayClaim(e, type, now);
    if (!may.ok) return { result: refuse(may.code, may.error) };
    if (type === "reaction") {
      const photos = await tx.get(store.collection(MEDIA).where("enrolmentId", "==", id).limit(100));
      const sent = photos.docs.filter((d) => d.data().state === "SAVED" && /^r[1-3]$/.test(String(d.data().slot))).length;
      if (sent < REACTION_PHOTOS) return { result: refuse("PHOTOS", `Add ${REACTION_PHOTOS} photos of your skin.`) };
    }
    const claim = store.collection(CLAIMS).doc(id);
    // Another refund already given for this product on the order: the reviewer sees it before deciding.
    const returned = await tx.get(store.collection("returns").where("orderId", "==", id).limit(10));
    const hasReturn = returned.docs.some((d) => d.data().uid === uid && !["REJECTED", "CANCELLED"].includes(String(d.data().status)));
    return {
      result: { ok: true },
      patch: { status: "CLAIMED" as const },
      write: () => {
        tx.create(claim, {
          uid, enrolmentId: id, orderId: e.orderId, productId: e.productId, productName: e.productName, brand: e.brand, category: String(raw.category ?? ""), type, description, early: may.early,
          status: "SUBMITTED", percentAtClaim: may.percent, refundable: e.refundable, payoutMethod: payout.method, hasReturn, notes: "", assignedDermatologist: null, dermVerdict: null, createdAt: now, updatedAt: now,
        });
        if (payout.method === "UPI" || payout.method === "BANK") tx.set(claim.collection("private").doc("payout"), { ...payout, savedAt: now });
        tx.create(store.collection(AUDIT).doc(), { action: "claim_filed", enrolmentId: id, actor: "customer", detail: type, at: now });
      },
    };
  });
  if (r?.ok) await tell(uid, id, "refund_program_claim", "submitted");
  return r ?? GONE;
}

export async function setReminder(store: Firestore, uid: string, id: string, minute: unknown, now: number): Promise<Answer> {
  if (!isReminderMinute(minute)) return refuse("BAD_REQUEST", "Choose a time between 8 AM and 9:30 PM.", 400);
  if (!(await mine(store, uid, id))) return GONE;
  return (await changeEnrolment<Answer>(store, id, now, async (e) => (e.closedAt !== null ? { result: refuse("CLOSED", "This program is closed.") } : { result: { ok: true }, patch: { reminderMinute: minute } }))) ?? GONE;
}
