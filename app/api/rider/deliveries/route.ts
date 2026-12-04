import { listJobs } from "@/lib/rider/portal";
import { lazyAdvance } from "@/lib/rider/dispatch/service";
import { riderRoute } from "@/lib/rider/http";

export const dynamic = "force-dynamic";

// The partner's open jobs, with the store (name, address, phone, map links), the drop area (full address only after
// pickup), COD amount, distance hint and what the job earns.
export const GET = riderRoute({ route: "deliveries", write: false, auth: true, ip: { max: 120, windowMs: 60_000 }, partner: { max: 60, windowMs: 60_000 } }, async ({ partner }) => {
  await lazyAdvance(); // every rider poll moves on any offer wave that has run out (throttled, never throws)
  return { body: { deliveries: await listJobs(partner?.id ?? "") } };
});
