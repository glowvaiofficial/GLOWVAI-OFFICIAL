import { riderRoute } from "@/lib/rider/http";
import { issuesOf, reportIssue } from "@/lib/rider/portal";

export const dynamic = "force-dynamic";

// The partner's own reports with the answer staff wrote, newest first.
export const GET = riderRoute({ route: "issues-get", write: false, auth: true, ip: { max: 600, windowMs: 60_000 }, partner: { max: 30, windowMs: 60_000 } }, async ({ partner }) => ({
  body: { issues: await issuesOf(partner!.id) },
}));

// A partner reports a problem to the admin team (Delivery > Partner issues).
export const POST = riderRoute({ route: "issues", write: true, auth: true, shared: true, ip: { max: 20, windowMs: 3_600_000 }, partner: { max: 8, windowMs: 3_600_000 } }, async ({ partner, body }) => ({
  body: await reportIssue(partner!, body.type, body.orderId, body.note),
}));
