import { riderRoute } from "@/lib/rider/http";
import { earningsOf } from "@/lib/rider/portal";

export const dynamic = "force-dynamic";

export const GET = riderRoute({ route: "earnings", write: false, auth: true, ip: { max: 600, windowMs: 60_000 }, partner: { max: 30, windowMs: 60_000 } }, async ({ partner }) => ({
  body: { earnings: await earningsOf(partner!.id) },
}));
