import { VendorError, invalid } from "@/lib/vendor/errors";
import { perMinute, preflight, readJson, vendorRoute } from "@/lib/vendor/http";
import { scrubContact } from "@/lib/vendor/orders";
import { applicationRef, loadVendor, operatorOf, patchCachedApplication } from "@/lib/vendor/store";

import { noteVendorActivity } from "@/lib/vendor/activityStore";

export const dynamic = "force-dynamic";

// A heartbeat younger than this with the same online flag is not written again (saves Firestore writes).
const HEARTBEAT_SKIP_MS = 45_000;

// Goes online or offline. With heartbeat: true it only records that the store was seen and returns the saved switch: a
// heartbeat never changes the switch, so a store switched off on one device is not switched on by another.
// Older installed apps still send { isOnline: true } every 60 s without the flag; that body works as before.
export const POST = vendorRoute({ route: "status", ip: perMinute(30), user: perMinute(20) }, async ({ req, me }) => {
  const body = (await readJson(req)) as Record<string, unknown> | null;
  const heartbeat = body?.heartbeat === true;
  if (!body || (!heartbeat && typeof body.isOnline !== "boolean")) throw invalid("Send isOnline as true or false.", { field: "isOnline" });
  const isOnline = body.isOnline === true;
  // Closing the store may carry a reason (3 to 120 characters) the admin sees; opening again clears it.
  const rawReason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (rawReason && (rawReason.length < 3 || rawReason.length > 120)) throw invalid("The reason must be 3 to 120 characters.", { field: "reason" });

  // Read fresh: a cached switch from another server instance could make a real change look like "nothing to do".
  const record = await loadVendor(me.uid, { fresh: true });
  const vendor = operatorOf(record);
  if (!record.app) throw new VendorError("NOT_APPROVED", 403);
  if (heartbeat) {
    if (!vendor.canOperate) throw new VendorError("NOT_APPROVED", 403);
    const seenAt = Date.now();
    if (vendor.lastSeenAt !== null && seenAt - vendor.lastSeenAt < HEARTBEAT_SKIP_MS) return { isOnline: vendor.isOnline, lastSeenAt: vendor.lastSeenAt };
    await applicationRef(me.uid).update({ lastSeenAt: seenAt });
    patchCachedApplication(me.uid, { lastSeenAt: seenAt });
    return { isOnline: vendor.isOnline, lastSeenAt: seenAt };
  }
  // Going offline is always allowed (a paused store should not stay shown as online); going online needs approval.
  if (isOnline && !vendor.canOperate) throw new VendorError("NOT_APPROVED", 403);

  const now = Date.now();
  if (vendor.isOnline === isOnline && !rawReason && vendor.lastSeenAt !== null && now - vendor.lastSeenAt < HEARTBEAT_SKIP_MS) {
    return { isOnline, lastSeenAt: vendor.lastSeenAt };
  }
  // onlineAt: when the store really switched itself on, so closing time does not undo a later choice (lib/vendor/closingRules.ts).
  const patch: Record<string, unknown> = isOnline
    ? { isOnline, lastSeenAt: now, updatedAt: now, pauseReason: null, pausedAt: null, ...(vendor.isOnline ? {} : { onlineAt: now, autoClosedAt: null }) }
    : { isOnline, lastSeenAt: now, updatedAt: now, ...(rawReason ? { pauseReason: scrubContact(rawReason), pausedAt: now } : {}) };
  await applicationRef(me.uid).update(patch);
  if (vendor.isOnline !== isOnline) await noteVendorActivity(me.uid, [{ kind: isOnline ? "ONLINE" : "OFFLINE", from: "", to: rawReason ? scrubContact(rawReason) : "" }], now);
  patchCachedApplication(me.uid, patch);
  return { isOnline, lastSeenAt: now };
});

export const OPTIONS = preflight;
