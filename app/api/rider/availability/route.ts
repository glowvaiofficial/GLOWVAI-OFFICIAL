import { riderRoute } from "@/lib/rider/http";
import { setOnline } from "@/lib/rider/portal";

export const dynamic = "force-dynamic";

export const POST = riderRoute({ route: "availability", write: true, auth: true, ip: { max: 30, windowMs: 60_000 }, partner: { max: 12, windowMs: 60_000 } }, async ({ partner, body }) => ({
  body: await setOnline(partner!, body.online, body.reason, body.note),
}));
