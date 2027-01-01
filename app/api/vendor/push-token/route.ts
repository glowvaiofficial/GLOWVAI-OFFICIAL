import { FieldValue } from "firebase-admin/firestore";
import { db } from "@/lib/shop/server";
import { invalid } from "@/lib/vendor/errors";
import { perMinute, preflight, readJson, vendorRoute } from "@/lib/vendor/http";
import { parseRingChannel } from "@/lib/vendor/offerRing";
import { parseVendorPushToken } from "@/lib/vendor/pushToken";
import { PUSH_TOKEN_MAX, tokenIdOf } from "@/lib/vendor/push";
import { planTokenSave } from "@/lib/shop/notifications/policy";
import { claimPushToken } from "@/lib/shop/pushTokenOwner";

export const dynamic = "force-dynamic";

// Registers this device for vendor notifications. Body: { token, platform: ios|android|web, tokenType: EXPO|FCM, ringChannel? }.
// ringChannel says this build created the loud new-order channel; a registration without it clears it.
// Stored at vendors/{uid}/pushTokens/{sha256(token)} with the token and its type; at most PUSH_TOKEN_MAX devices per
// vendor. Re-sending a token that is already stored only refreshes it. A new device over the cap takes the place of the one that
// registered longest ago (an old phone or a removed install), so the store's current phone always rings.
// Returns { registered, devices }. The token is never sent back.
export const POST = vendorRoute({ route: "push-token", ip: perMinute(10), user: perMinute(5) }, async ({ req, me }) => {
  const body = await readJson(req);
  const parsed = parseVendorPushToken(body);
  if (!parsed.ok) throw invalid(parsed.error, { field: parsed.field });
  const { token, platform, tokenType } = parsed.value;
  const ringChannel = parseRingChannel(body);

  const store = db();
  const col = store.collection("vendors").doc(me.uid).collection("pushTokens");
  const id = tokenIdOf(token);
  const now = Date.now();
  let devices = 0;

  await store.runTransaction(async (tx) => {
    const [mine, all] = await Promise.all([tx.get(col.doc(id)), tx.get(col.limit(PUSH_TOKEN_MAX + 5))]);
    const plan = planTokenSave(all.docs.map((d) => ({ id: d.id, updatedAt: Number(d.get("updatedAt")) || 0 })), id, PUSH_TOKEN_MAX);
    for (const old of plan.evict) tx.delete(col.doc(old));
    tx.set(
      col.doc(id),
      { token, platform, tokenType, ringChannel: ringChannel ?? FieldValue.delete(), updatedAt: now, createdAt: mine.exists ? (mine.get("createdAt") ?? now) : now },
      { merge: true },
    );
    devices = all.size - plan.evict.length + (mine.exists ? 0 : 1);
  });
  await claimPushToken(store, id, col.doc(id));

  return { registered: true, devices };
});

// Forgets this device when the vendor signs out, so its new-order ring stops there. Body: { token }. Only the caller's own
// device can be removed, and removing one that is not stored is fine.
export const DELETE = vendorRoute({ route: "push-token-delete", ip: perMinute(10), user: perMinute(5) }, async ({ req, me }) => {
  const token = ((await readJson(req)) as { token?: unknown } | null)?.token;
  if (typeof token !== "string" || token.length < 20 || token.length > 4096) throw invalid("The device token is not valid.", { field: "token" });
  await db().collection("vendors").doc(me.uid).collection("pushTokens").doc(tokenIdOf(token)).delete();
  return { removed: true };
});

export const OPTIONS = preflight;
