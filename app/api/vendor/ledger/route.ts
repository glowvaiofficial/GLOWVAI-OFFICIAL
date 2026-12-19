import { VendorError, invalid } from "@/lib/vendor/errors";
import { perMinute, preflight, vendorRoute } from "@/lib/vendor/http";
import { computeVendorLedger, parseCursor, parseLimit, parseRange } from "@/lib/vendor/money";
import { loadMoney } from "@/lib/vendor/moneyStore";
import { loadVendor, operatorOf } from "@/lib/vendor/store";

export const dynamic = "force-dynamic";

// Sales, returns and payouts in time order with a running balance, built only from existing records. ?from=&to= are IST
// days (YYYY-MM-DD, default the last 30 days, at most 366 days). No commission or fee is shown unless a settlement stored it.
export const GET = vendorRoute({ route: "ledger", ip: perMinute(300), user: perMinute(30) }, async ({ req, me }) => {
  const q = new URL(req.url).searchParams;
  const range = parseRange(q.get("from"), q.get("to"), Date.now());
  const limit = parseLimit(q.get("limit"));
  const cursor = parseCursor(q.get("cursor"));
  if (!range || limit === null || cursor === null) throw invalid("Choose a valid date range (at most 366 days).");
  const vendor = operatorOf(await loadVendor(me.uid));
  if (!vendor.approved) throw new VendorError("NOT_APPROVED", 403);
  const data = await loadMoney(me.uid);
  return { ...computeVendorLedger({ ...data, from: range.from, to: range.to, cursor, limit }), fromDay: range.fromDay, toDay: range.toDay };
});

export const OPTIONS = preflight;
