import { riderRoute } from "@/lib/rider/http";
import { settlementsOf } from "@/lib/rider/settlementsStore";

export const dynamic = "force-dynamic";

// The signed-in rider's own payout history, newest week first: paid weeks (with the payment reference and date) and the
// unpaid earnings still waiting. Rupees, like /api/rider/earnings. Read only; no other rider, admin note or bank detail.
export const GET = riderRoute({ route: "settlements", write: false, auth: true, ip: { max: 300, windowMs: 60_000 }, partner: { max: 30, windowMs: 60_000 } }, async ({ partner }) => {
  return { body: await settlementsOf(partner!.id) };
});
