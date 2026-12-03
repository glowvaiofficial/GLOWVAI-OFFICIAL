// Firestore reads and writes for customer notifications: the in-app list (users/{uid}/notifications), push tokens
// (users/{uid}/pushTokens) and preferences (users/{uid}.notificationPrefs). Server-only, Admin SDK only. Clients never
// reach these collections directly; the routes under app/api/shop/notifications/* call this module.
import "server-only";
import { FieldPath } from "firebase-admin/firestore";
import { db } from "./server";
import {
  MAX_NOTIFICATIONS,
  MAX_READ_IDS,
  MAX_TOKENS_PER_USER,
  decodeCursor,
  encodeCursor,
  planMarkRead,
  planTokenSave,
  prefsFrom,
  inAppOffersOn,
  tokenHash,
  type NotificationPrefs,
  type NotificationView,
  type ReadRequest,
} from "./notifications/policy";
import { isRelatedId, type RenderedNotification } from "./notifications/templates";
import type { PushTokenType } from "./notifications/policy";
import {
  MAX_BROADCASTS_SHOWN,
  applyBroadcastDismiss,
  applyBroadcastRead,
  categoryOfType,
  countUnread,
  isBroadcastItemId,
  linkForPersonal,
  mergeInbox,
  stateFrom,
  visibleBroadcasts,
  type BroadcastDoc,
  type BroadcastState,
  type InboxCategory,
  type InboxItem,
} from "./notifications/inbox";

const userDoc = (uid: string) => db().collection("users").doc(uid);
const inbox = (uid: string) => userDoc(uid).collection("notifications");
const tokens = (uid: string) => userDoc(uid).collection("pushTokens");

// Writes one in-app notification and keeps the list at MAX_NOTIFICATIONS, deleting the oldest in the same transaction.
// The read of the overflow happens before any write, as Firestore requires.
export async function writeInApp(uid: string, rendered: RenderedNotification, relatedId: string | null, now: number): Promise<string> {
  const store = db();
  const col = inbox(uid);
  const ref = col.doc();
  await store.runTransaction(async (tx) => {
    // The newest MAX-1 existing notifications stay; everything after them (the oldest) is deleted. Only that overflow is
    // read, so a write costs one query rather than reading the whole list. The pure rule is planTrim in policy.ts.
    const overflow = await tx.get(col.orderBy("createdAt", "desc").offset(MAX_NOTIFICATIONS - 1).limit(200));
    for (const d of overflow.docs) tx.delete(d.ref);
    tx.create(ref, {
      type: rendered.type,
      title: rendered.title,
      body: rendered.body,
      relatedType: rendered.relatedType,
      relatedId: relatedId ?? null,
      createdAt: now,
      readAt: null,
    });
  });
  return ref.id;
}

const toView = (id: string, d: Record<string, unknown>): NotificationView => ({
  id,
  type: String(d.type ?? ""),
  title: String(d.title ?? ""),
  body: String(d.body ?? ""),
  relatedType: (d.relatedType as NotificationView["relatedType"]) ?? "account",
  relatedId: isRelatedId(d.relatedId) ? d.relatedId : null,
  createdAt: Number(d.createdAt) || 0,
  readAt: typeof d.readAt === "number" ? d.readAt : null,
});

// One page, newest first. The cursor is the last item of the previous page.
export async function listInApp(uid: string, limit: number, cursor: string | null): Promise<{ items: NotificationView[]; nextCursor: string | null } | null> {
  const after = cursor === null ? null : decodeCursor(cursor);
  if (cursor !== null && !after) return null;
  let query = inbox(uid).orderBy("createdAt", "desc").orderBy(FieldPath.documentId(), "desc").limit(limit + 1);
  if (after) query = query.startAfter(after.createdAt, after.id);
  const snap = await query.get();
  const pageDocs = snap.docs.slice(0, limit);
  const items = pageDocs.map((d) => toView(d.id, d.data()));
  const last = items[items.length - 1];
  const nextCursor = snap.docs.length > limit && last ? encodeCursor(last.createdAt, last.id) : null;
  return { items, nextCursor };
}

export async function unreadCount(uid: string): Promise<number> {
  const agg = await inbox(uid).where("readAt", "==", null).count().get();
  return agg.data().count;
}

// Marks notifications read. Only the caller's own collection is read, so an id that belongs to someone else (or does
// not exist) matches nothing. Returns how many were marked.
export async function markInAppRead(uid: string, request: ReadRequest, now: number): Promise<number> {
  const col = inbox(uid);
  const owned = request.all
    ? (await col.where("readAt", "==", null).limit(MAX_READ_IDS).get()).docs.map((d) => ({ id: d.id, readAt: d.data().readAt ?? null }))
    : (await db().getAll(...(request.ids ?? []).map((id) => col.doc(id)))).filter((s) => s.exists).map((s) => ({ id: s.id, readAt: s.data()?.readAt ?? null }));
  const ids = planMarkRead(owned, request);
  if (ids.length === 0) return 0;
  const batch = db().batch();
  for (const id of ids) batch.update(col.doc(id), { readAt: now });
  await batch.commit();
  return ids.length;
}

// Preferences and the marketing consent the profile stores. Missing values take the defaults.
export async function prefsFor(uid: string): Promise<{ prefs: NotificationPrefs; marketingConsent: boolean }> {
  const snap = await userDoc(uid).get();
  const d = (snap.data() ?? {}) as Record<string, unknown>;
  const consents = (d.consents ?? {}) as Record<string, unknown>;
  return { prefs: prefsFrom(d.notificationPrefs), marketingConsent: consents.marketing === true };
}

export async function savePrefs(uid: string, patch: Partial<NotificationPrefs>, now: number): Promise<NotificationPrefs> {
  const ref = userDoc(uid);
  let saved: NotificationPrefs = prefsFrom(null);
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    saved = { ...prefsFrom((snap.data() ?? {}).notificationPrefs), ...patch };
    tx.set(ref, { notificationPrefs: saved, updatedAt: now }, { merge: true });
  });
  return saved;
}

// Saves an FCM token for the customer. The document id is the SHA-256 of the token. Over the cap, the least recently
// refreshed token is removed in the same transaction.
export async function saveToken(uid: string, token: string, now: number, tokenType: PushTokenType = "FCM"): Promise<void> {
  const col = tokens(uid);
  const id = tokenHash(token);
  await db().runTransaction(async (tx) => {
    const existing = await tx.get(col.orderBy("updatedAt", "asc").limit(MAX_TOKENS_PER_USER + 20));
    const plan = planTokenSave(
      existing.docs.map((d) => ({ id: d.id, updatedAt: Number(d.data().updatedAt) || 0 })),
      id,
    );
    for (const evict of plan.evict) tx.delete(col.doc(evict));
    tx.set(col.doc(id), { token, tokenType, updatedAt: now, ...(plan.alreadyRegistered ? {} : { createdAt: now }) }, { merge: true });
  });
}

export async function removeToken(uid: string, token: string): Promise<void> {
  await tokens(uid).doc(tokenHash(token)).delete();
}

// Idempotency claims for server-sent events (POST /api/shop/internal/notify). One document per (uid, type, relatedId),
// created with a create() so two racing calls cannot both win. Stored beside the in-app list, never shown to a client.
const claims = (uid: string) => userDoc(uid).collection("notifyClaims");

export async function claimNotification(uid: string, claimId: string, now: number): Promise<boolean> {
  try {
    await claims(uid).doc(claimId).create({ createdAt: now });
    return true;
  } catch (err) {
    const code = (err as { code?: unknown } | null)?.code;
    if (code === 6 || code === "already-exists") return false;
    throw err;
  }
}

export async function releaseNotificationClaim(uid: string, claimId: string): Promise<void> {
  await claims(uid).doc(claimId).delete().catch(() => undefined);
}

// Every token the customer has. Used by the sender only; never returned to a client.
export async function tokensFor(uid: string): Promise<{ id: string; token: string; tokenType: PushTokenType }[]> {
  const snap = await tokens(uid).limit(MAX_TOKENS_PER_USER).get();
  return snap.docs
    .map((d) => ({ id: d.id, token: String(d.data().token ?? ""), tokenType: (d.data().tokenType === "EXPO" ? "EXPO" : d.data().tokenType === "FCM_APP" ? "FCM_APP" : "FCM") as PushTokenType }))
    .filter((t) => t.token.length > 0);
}

export async function dropTokens(uid: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const batch = db().batch();
  for (const id of ids) batch.delete(tokens(uid).doc(id));
  await batch.commit();
}

// ---- Merged inbox: personal notifications + broadcasts ------------------------------------------------------------
// Broadcasts are ONE document each in broadcasts/{id}, written by the admin. They are never copied to a customer. The
// customer's read and dismissed marks live in one small document, users/{uid}/notifState/broadcasts. The broadcast list
// is cached in memory for 60 seconds per server instance, so many customers cost one query a minute, not one each.
const broadcastState = (uid: string) => userDoc(uid).collection("notifState").doc("broadcasts");
const BROADCAST_TTL_MS = 60_000;
let broadcastCache: { at: number; docs: BroadcastDoc[] } | null = null;

async function loadBroadcasts(now: number): Promise<BroadcastDoc[]> {
  if (broadcastCache && now - broadcastCache.at < BROADCAST_TTL_MS) return broadcastCache.docs;
  const snap = await db().collection("broadcasts").orderBy("createdAt", "desc").limit(MAX_BROADCASTS_SHOWN + 10).get();
  const docs = snap.docs.map((d) => {
    const v = d.data();
    return {
      id: d.id,
      type: String(v.type ?? ""),
      title: String(v.title ?? ""),
      body: String(v.body ?? ""),
      imageUrl: typeof v.imageUrl === "string" ? v.imageUrl : null,
      link: v.link ?? null,
      createdAt: Number(v.createdAt) || 0,
      status: String(v.status ?? ""),
      audience: v.audience ?? { kind: "all" },
    } satisfies BroadcastDoc;
  });
  broadcastCache = { at: now, docs };
  return docs;
}

// Test hook: forget the cached broadcast list.
export function resetBroadcastCache(): void {
  broadcastCache = null;
}

const FALLBACK_ACCOUNT_AGE_MS = 7 * 24 * 60 * 60 * 1000;

async function broadcastContext(uid: string, now: number): Promise<{ state: BroadcastState; visible: InboxItem[] }> {
  const [stateSnap, userSnap, docs] = await Promise.all([broadcastState(uid).get(), userDoc(uid).get(), loadBroadcasts(now)]);
  const u = (userSnap.data() ?? {}) as Record<string, unknown>;
  const created = Number(u.createdAt) || now - FALLBACK_ACCOUNT_AGE_MS;
  const state = stateFrom(stateSnap.data());
  return { state, visible: visibleBroadcasts(docs, state, { accountCreatedAt: created, offersOn: inAppOffersOn(u.notificationPrefs) }) };
}

const toItem = (v: NotificationView): InboxItem => ({
  id: v.id,
  type: v.type,
  category: categoryOfType(v.type),
  title: v.title,
  body: v.body,
  imageUrl: null,
  link: linkForPersonal(v.type, v.relatedType, v.relatedId),
  relatedType: v.relatedType,
  relatedId: v.relatedId,
  createdAt: v.createdAt,
  readAt: v.readAt,
});

// One page of the merged inbox. Broadcasts join the first page (at most 30), so a later page is personal only.
export async function listInbox(uid: string, limit: number, cursor: string | null, category: InboxCategory | null, now: number): Promise<{ items: InboxItem[]; nextCursor: string | null; unreadCount: number } | null> {
  const page = await listInApp(uid, limit, cursor);
  if (!page) return null;
  const ctx = await broadcastContext(uid, now);
  const items = mergeInbox(page.items.map(toItem), ctx.visible, category, cursor === null);
  const personalUnread = await unreadCount(uid);
  return { items, nextCursor: page.nextCursor, unreadCount: personalUnread + countUnread(ctx.visible) };
}

// The badge number: unread personal notifications plus unread visible broadcasts. Two reads and one count query.
export async function unreadTotal(uid: string, now: number): Promise<number> {
  const [personal, ctx] = await Promise.all([unreadCount(uid), broadcastContext(uid, now)]);
  return personal + countUnread(ctx.visible);
}

export async function markInboxRead(uid: string, request: ReadRequest, now: number): Promise<number> {
  const bcIds = (request.ids ?? []).filter(isBroadcastItemId);
  const personal: ReadRequest = request.all ? { all: true } : { ids: (request.ids ?? []).filter((id) => !isBroadcastItemId(id)) };
  let marked = 0;
  if (request.all || (personal.ids ?? []).length > 0) marked += await markInAppRead(uid, personal, now);
  if (request.all || bcIds.length > 0) {
    const ctx = await broadcastContext(uid, now);
    const visibleIds = ctx.visible.filter((i) => i.readAt === null).map((i) => i.id);
    const next = applyBroadcastRead(ctx.state, request.all ? "all" : bcIds, visibleIds, now);
    await broadcastState(uid).set(next);
    marked += request.all ? visibleIds.length : bcIds.filter((id) => visibleIds.includes(id)).length;
  }
  return marked;
}

export async function dismissInbox(uid: string, ids: string[], now: number): Promise<number> {
  const bcIds = ids.filter(isBroadcastItemId);
  const personalIds = ids.filter((id) => !isBroadcastItemId(id));
  let removed = 0;
  if (personalIds.length > 0) {
    const col = inbox(uid);
    const snaps = (await db().getAll(...personalIds.map((id) => col.doc(id)))).filter((s) => s.exists);
    const batch = db().batch();
    for (const s of snaps) batch.delete(s.ref);
    if (snaps.length > 0) await batch.commit();
    removed += snaps.length;
  }
  if (bcIds.length > 0) {
    const ctx = await broadcastContext(uid, now);
    const next = applyBroadcastDismiss(ctx.state, bcIds, ctx.visible.map((i) => i.id), now);
    await broadcastState(uid).set(next);
    removed += bcIds.length;
  }
  return removed;
}
