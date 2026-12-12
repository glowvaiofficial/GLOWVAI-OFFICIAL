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
