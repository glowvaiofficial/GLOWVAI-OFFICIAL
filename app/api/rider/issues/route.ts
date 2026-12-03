import { riderRoute } from "@/lib/rider/http";
import { reportIssue } from "@/lib/rider/portal";

export const dynamic = "force-dynamic";

// A partner reports a problem to the admin team (Delivery > Partner issues).
export const POST = riderRoute({ route: "issues", write: true, auth: true, shared: true, ip: { max: 20, windowMs: 3_600_000 }, partner: { max: 8, windowMs: 3_600_000 } }, async ({ partner, body }) => ({
  body: await reportIssue(partner!, body.type, body.orderId, body.note),
}));
