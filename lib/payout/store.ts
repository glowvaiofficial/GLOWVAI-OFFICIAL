import "server-only";
import { db } from "@/lib/shop/server";
import { payoutDocId, payoutView, type PayoutInput, type PayoutRole, type PayoutView } from "./account";

const col = () => db().collection("payoutAccounts");

/** Saves the full details (server-only collection) and returns the masked view. */
export async function savePayoutAccount(role: PayoutRole, uid: string, input: PayoutInput, now: number): Promise<PayoutView> {
  await col().doc(payoutDocId(role, uid)).set({ role, uid, ...input, updatedAt: now });
  return payoutView(input);
}
