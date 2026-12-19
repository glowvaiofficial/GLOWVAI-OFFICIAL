// Bounded reads for the rider's payout history: this rider's own documents only. Read only.
import "server-only";
import { db } from "@/lib/shop/server";
import { EARNINGS_READ_LIMIT, SETTLEMENT_READ_LIMIT, buildSettlements } from "./settlements";

type Doc = Record<string, unknown>;

export async function settlementsOf(partnerId: string) {
  const [paid, earned] = await Promise.all([
    db().collection("riderSettlements").where("partnerId", "==", partnerId).limit(SETTLEMENT_READ_LIMIT).get(),
    db().collection("riderEarnings").where("partnerId", "==", partnerId).limit(EARNINGS_READ_LIMIT).get(),
  ]);
  return buildSettlements({
    partnerId,
    settlements: paid.docs.map((d) => ({ id: d.id, data: d.data() as Doc })),
    earnings: earned.docs.map((d) => d.data() as Doc),
    readsCapped: paid.size >= SETTLEMENT_READ_LIMIT || earned.size >= EARNINGS_READ_LIMIT,
  });
}
