import { db, adminAuth } from "./server";
import { expireAtFor, maskPhone, nextOpen, openDocId, type OpenRecord } from "./appOpens";

/**
 * Notes that this phone account opened the app today. Best effort: any failure is swallowed, so it can never slow down
 * or break the request it rides on. Phone accounts only (callers check that).
 */
export async function recordAppOpen(uid: string, now = Date.now()): Promise<void> {
  try {
    const ref = db().collection("appOpens").doc(openDocId(uid, now));
    const snap = await ref.get();
    const existing = snap.exists ? (snap.data() as OpenRecord) : undefined;
    const decision = nextOpen(existing, now);
    if (!decision.write) return;
    const record: Record<string, unknown> = {
      uid,
      day: openDocId(uid, now).slice(0, 10),
      firstOpenAt: decision.firstOpenAt,
      lastOpenAt: decision.lastOpenAt,
      opens: decision.opens,
      expireAt: expireAtFor(now),
    };
    if (!snap.exists) {
      const [profile, account] = await Promise.all([
        db().collection("users").doc(uid).get().catch(() => null),
        adminAuth().getUser(uid).catch(() => null),
      ]);
      record.name = String((profile?.data() as { name?: unknown } | undefined)?.name ?? "").trim().slice(0, 60);
      record.phone = maskPhone(account?.phoneNumber);
    }
    await ref.set(record, { merge: true });
  } catch {
    // never block the app
  }
}
