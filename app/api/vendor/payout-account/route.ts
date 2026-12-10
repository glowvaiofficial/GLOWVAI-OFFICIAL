import { VendorError, invalid } from "@/lib/vendor/errors";
import { perMinute, preflight, readJson, vendorRoute } from "@/lib/vendor/http";
import { mayManageStore } from "@/lib/vendor/state";
import { applicationRef, loadVendor, operatorOf, patchCachedApplication } from "@/lib/vendor/store";
import { applicationPatch, parsePayoutAccount, payoutView } from "@/lib/payout/account";
import { savePayoutAccount } from "@/lib/payout/store";

export const dynamic = "force-dynamic";

const MAX_BODY = 2 * 1024;

// The store adds or changes its own payout account. The full number goes to a server-only collection; the store only ever sees the last 4 digits.
export const PUT = vendorRoute({ route: "payout-account-put", ip: perMinute(20), user: perMinute(6) }, async ({ req, me }) => {
  const body = await readJson(req, MAX_BODY);
  const record = await loadVendor(me.uid, { fresh: true });
  if (!record.app || !mayManageStore(operatorOf(record))) throw new VendorError("NOT_APPROVED", 403);
  const parsed = parsePayoutAccount(body);
  if (!parsed.ok) throw invalid(parsed.error, { field: parsed.field });
  const now = Date.now();
  const bank = await savePayoutAccount("vendor", me.uid, parsed.value, now);
  const patch = applicationPatch("vendor", parsed.value, now);
  await applicationRef(me.uid).update(patch);
  patchCachedApplication(me.uid, patch);
  return { bank: payoutView(parsed.value), saved: bank.accLast4 !== "" || !!bank.upiVpa };
});

export const OPTIONS = preflight;
