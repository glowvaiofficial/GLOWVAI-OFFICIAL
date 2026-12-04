import { riderRoute } from "@/lib/rider/http";
import { historyOf } from "@/lib/rider/portal";

export const dynamic = "force-dynamic";

export const GET = riderRoute({ route: "history", write: false, auth: true, ip: { max: 600, windowMs: 60_000 }, partner: { max: 30, windowMs: 60_000 } }, async ({ partner }) => ({
  body: { history: await historyOf(partner!.id) },
}));
