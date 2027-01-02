// "Running low? Take a new scan and reorder." Once a day, from 10 am India time, to customers whose delivered product is about to
// run out (./reorderRules.ts). Costs one small read while no product has the setting.
//
// reorderReminders/{orderId} remembers that an order was told, so a run that stops half way goes on where it was.
import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { notifyCustomer } from "./notify";
import { istClock } from "./slots";
import { daysToLookBack, dueLine, lastsDaysOf, type Line } from "./reorderRules";

const DAY_MS = 86_400_000;
const IST_MS = 19_800_000;
const PAGE = 300;
const FROM_HOUR = 10;

export async function sendReorderReminders(store: Firestore, now = Date.now(), tell: typeof notifyCustomer = notifyCustomer): Promise<{ told: number }> {
  if (istClock(now).hour < FROM_HOUR) return { told: 0 };
  const today = Math.floor((now + IST_MS) / DAY_MS);
  const runRef = store.collection("nudgeRuns").doc("reorder");
  if (Number((await runRef.get()).data()?.day) === today) return { told: 0 };
  const products = await store.collection("products").where("lastsDays", ">", 0).select("lastsDays").get();
  const lasts = new Map(products.docs.flatMap((d) => { const n = lastsDaysOf(d.data().lastsDays); return n === null ? [] : [[d.id, n] as const]; }));
  let told = 0;
  for (const day of daysToLookBack(lasts.values())) {
    const from = (today - day) * DAY_MS - IST_MS;
    const delivered = await store.collection("orders").where("deliveredAt", ">=", from).where("deliveredAt", "<", from + DAY_MS).limit(PAGE).get();
    for (const d of delivered.docs) {
      const o = d.data();
      const line = o.status === "DELIVERED" && typeof o.userId === "string" ? dueLine((Array.isArray(o.items) ? o.items : []) as Line[], lasts, day) : null;
      if (!line || (await orderedAgain(store, o.userId, line.productId, Number(o.deliveredAt)))) continue;
      try {
        await store.collection("reorderReminders").doc(d.id).create({ productId: line.productId, at: now });
      } catch {
        continue; // told before
      }
      await tell(o.userId, { type: "reorder_reminder", relatedId: line.productId });
      told += 1;
    }
  }
  await runRef.set({ day: today, told, updatedAt: now });
  return { told };
}

/** Bought the same product again since: nothing to remind of. */
async function orderedAgain(store: Firestore, uid: string, productId: string, since: number): Promise<boolean> {
  const later = await store.collection("orders").where("userId", "==", uid).orderBy("createdAt", "desc").limit(20).get();
  return later.docs.some((d) => Number(d.data().createdAt) > since && d.data().status !== "CANCELLED" && (d.data().items as Line[] | undefined)?.some((i) => i.productId === productId));
}
