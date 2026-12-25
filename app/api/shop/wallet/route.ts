import { NextRequest } from "next/server";
import { firestoreRepo } from "@/lib/shop/growth/firestoreRepo";
import { moneyView } from "@/lib/shop/money";
import { customerFrom, db, json, limitByIp, limitByUser } from "@/lib/shop/server";
import { walletSummaryLive, walletHistoryLive } from "@/lib/shop/wallet/live";
import { topupsEnabled } from "@/lib/shop/wallet/recheck";

export const dynamic = "force-dynamic";

// The signed-in customer's GlowVai Coins wallet: balance, the rate, the limits, and the first page of history. Beside it,
// their GlowVai Money (refunds kept in the app, lib/shop/money.ts): balance and latest entries.
// Read-only. Limit: 60 reads a minute per customer.
export async function GET(req: NextRequest) {
  const ipLimited = limitByIp(req, "wallet-get", 600);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const userLimited = limitByUser(customer.uid, "wallet-get", 60);
  if (userLimited) return userLimited;
  const [summary, history, money] = await Promise.all([walletSummaryLive(customer.uid), walletHistoryLive(customer.uid, null), moneyView(firestoreRepo(db()), customer.uid)]);
  if (!history.ok) return json({ ok: false, error: "Your wallet could not be loaded." }, 500);
  // topupEnabled tells the app whether to offer "Add coins" at all (it is off until the owner turns top-ups on).
  return json({ ok: true, wallet: { ...summary, topupEnabled: topupsEnabled() }, history: history.rows, nextCursor: history.nextCursor, money: { ...money, enabled: money.enabled && customer.phoneAccount } });
}
