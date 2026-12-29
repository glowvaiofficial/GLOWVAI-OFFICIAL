// Sends one partner notice (./partnerNotice.ts) once. The claim is a create(), so two racing calls cannot both send.
import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { notifyVendorMessageRetry } from "@/lib/vendor/notify";
import { notifyRiderMessageRetry } from "@/lib/rider/dispatch/notify";
import { RIDER_PUSH_CHANNEL } from "@/lib/rider/dispatch/push";
import { partnerNoticeId, type PartnerNotice } from "./partnerNotice";

const KEEP_MS = 90 * 86_400_000;

export async function sendPartnerNotice(store: Firestore, n: PartnerNotice, now = Date.now()): Promise<boolean> {
  try {
    await store.collection("partnerNoticeClaims").doc(partnerNoticeId(n)).create({ role: n.role, type: n.type, createdAt: now, expiresAt: new Date(now + KEEP_MS) });
  } catch (err) {
    const code = (err as { code?: unknown } | null)?.code;
    if (code === 6 || code === "already-exists") return false;
    throw err;
  }
  const data = { type: `${n.role}_${n.type}` };
  if (n.role === "vendor") await notifyVendorMessageRetry(n.id, n.key, { ...n.text, data: { ...data, channelId: "order-updates" } });
  else await notifyRiderMessageRetry(n.id, n.key, { ...n.text, data: { ...data, channelId: RIDER_PUSH_CHANNEL } });
  return true;
}
