import "server-only";
import { db } from "./server";
import { afterAttempt, firstDelay, isDue, isExpired, OUTBOX_BATCH, readItem, shouldQueue, type OutboxItem } from "./pushOutboxRules";

const col = () => db().collection("pushOutbox");

/** Keeps a failed store or rider push for retry. Never throws. */
export async function enqueueFailedPush(result: { sent: number; failed: number }, item: Pick<OutboxItem, "kind" | "targetId" | "orderId" | "message" | "view">, now = Date.now()): Promise<void> {
  if (!shouldQueue(result)) return;
  try {
    await col().add({ ...item, createdAt: now, attempts: 0, nextAt: now + firstDelay(), done: false, failed: false });
  } catch {
    // the queue must never hurt the action that called it
  }
}

let lastDrain = 0;
const DRAIN_GAP_MS = 15_000;

/**
 * Tries the due queued pushes again (at most once per 15 s per server instance; called from the store and rider polls).
 * A retry never queues again: the queue itself decides the next attempt. Never throws.
 */
export async function drainPushOutbox(now = Date.now()): Promise<number> {
  if (now - lastDrain < DRAIN_GAP_MS) return 0;
  lastDrain = now;
  let sent = 0;
  try {
    const snap = await col().where("done", "==", false).limit(OUTBOX_BATCH).get();
    // Imported here so this file does not pull the sender modules into every route that only enqueues.
    const { retryQueuedPush } = await import("./pushOutboxSend");
    for (const d of snap.docs) {
      const item = readItem(d.data());
      if (!item) {
        await d.ref.update({ done: true, failed: true }).catch(() => undefined);
        continue;
      }
      if (isExpired(item, now)) {
        await d.ref.update({ done: true, failed: true }).catch(() => undefined);
        continue;
      }
      if (!isDue(item, now)) continue;
      const delivered = await retryQueuedPush(item, now);
      await d.ref.update(afterAttempt(item, delivered, now)).catch(() => undefined);
      if (delivered) sent += 1;
    }
  } catch {
    return sent;
  }
  return sent;
}
