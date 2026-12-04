import { riderRoute } from "@/lib/rider/http";
import { profileOf } from "@/lib/rider/portal";

export const dynamic = "force-dynamic";

export const GET = riderRoute({ route: "me", write: false, auth: true, ip: { max: 600, windowMs: 60_000 }, partner: { max: 60, windowMs: 60_000 } }, async ({ partner }) => ({
  body: { partner: await profileOf(partner!.id) },
}));
