import { riderRoute } from "@/lib/rider/http";
import { earningsOf } from "@/lib/rider/portal";
import { readDispatchSettings } from "@/lib/rider/dispatch/service";

export const dynamic = "force-dynamic";

// The rider's earnings and the cash they hold for GlowVai. The cash block also says the limit and whether it is reached: at
// the limit the dispatcher stops offering cash-on-delivery orders until the rider hands the cash in, and the app says so.
export const GET = riderRoute({ route: "earnings", write: false, auth: true, ip: { max: 600, windowMs: 60_000 }, partner: { max: 30, windowMs: 60_000 } }, async ({ partner }) => {
  const [earnings, settings] = await Promise.all([earningsOf(partner!.id), readDispatchSettings()]);
  const limit = settings.cashLimit;
  return { body: { earnings: { ...earnings, cash: { ...earnings.cash, limit, atLimit: earnings.cash.balance >= limit } } } };
});
