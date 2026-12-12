import "server-only";
import { db } from "./server";
import { CHAT_MAX_MESSAGES, readMessages, type ChatMessage, type ChatSide } from "./orderChat";

const col = (orderId: string) => db().collection("orders").doc(orderId).collection("chat");

/** The newest messages (up to the per-order cap), oldest first. */
export async function listChat(orderId: string, afterAt = 0): Promise<ChatMessage[]> {
  const snap = await col(orderId).orderBy("at", "desc").limit(CHAT_MAX_MESSAGES).get();
  return readMessages(snap.docs.map((d) => ({ id: d.id, data: d.data() }))).filter((m) => m.at > afterAt);
}

/** Adds a message unless the order already holds the maximum. Returns null when full. */
export async function addChat(orderId: string, from: ChatSide, text: string, now = Date.now()): Promise<ChatMessage | null> {
  const count = await col(orderId).count().get();
  if (count.data().count >= CHAT_MAX_MESSAGES) return null;
  const ref = col(orderId).doc();
  await ref.set({ from, text, at: now });
  return { id: ref.id, from, text, at: now };
}

/** True when a push for this side may go out now (at most one per minute per side), and records it. Quiet failures never block the message. */
export async function claimChatPush(orderId: string, side: ChatSide, now = Date.now(), gapMs = 60_000): Promise<boolean> {
  const ref = db().collection("orders").doc(orderId);
  try {
    return await db().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const last = Number(((snap.data()?.chatPush ?? {}) as Record<string, unknown>)[side]) || 0;
      if (now - last < gapMs) return false;
      tx.update(ref, { [`chatPush.${side}`]: now });
      return true;
    });
  } catch {
    return false;
  }
}
