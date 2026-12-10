import { RiderError } from "@/lib/rider/errors";
import { riderRoute } from "@/lib/rider/http";
import { applicationRef, loadRider } from "@/lib/rider/store";
import { applicationPatch, parsePayoutAccount, payoutView } from "@/lib/payout/account";
import { savePayoutAccount } from "@/lib/payout/store";

export const dynamic = "force-dynamic";

// The rider adds or changes their own payout account. The full number goes to a server-only collection; the rider only ever sees the last 4 digits.
export const PUT = riderRoute(
  { route: "payout-account-put", write: true, auth: false, identity: true, allowUnverified: true, shared: true, ip: { max: 30, windowMs: 60_000 }, partner: { max: 6, windowMs: 60_000 } },
  async ({ me, body }) => {
    const { app } = await loadRider(me!.uid);
    if (!app) throw new RiderError("NO_APPLICATION", 404, "Finish your rider application first.");
    const parsed = parsePayoutAccount(body);
    if (!parsed.ok) throw new RiderError("INVALID_INPUT", 400, parsed.error);
    const now = Date.now();
    await savePayoutAccount("rider", me!.uid, parsed.value, now);
    await applicationRef(me!.uid).update(applicationPatch("rider", parsed.value, now));
    return { body: { payout: payoutView(parsed.value) } };
  },
);
