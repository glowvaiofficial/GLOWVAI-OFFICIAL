import { VendorError, invalid } from "@/lib/vendor/errors";
import { perMinute, preflight, vendorRoute } from "@/lib/vendor/http";
import { page, parseCursor, parseLimit, settlementRows } from "@/lib/vendor/money";
import { loadMoney } from "@/lib/vendor/moneyStore";
import { loadVendor, operatorOf } from "@/lib/vendor/store";

export const dynamic = "force-dynamic";

// This store's own payouts, newest first: period, amount, status, and the UTR and paid date once paid. Read only.
export const GET = vendorRoute({ route: "settlements", ip: perMinute(300), user: perMinute(30) }, async ({ req, me }) => {
  const q = new URL(req.url).searchParams;
  const limit = parseLimit(q.get("limit"), 50, 20);
  const cursor = parseCursor(q.get("cursor"));
  if (limit === null || cursor === null) throw invalid("That page request is not valid.");
  const vendor = operatorOf(await loadVendor(me.uid));
  if (!vendor.approved) throw new VendorError("NOT_APPROVED", 403);
  const data = await loadMoney(me.uid);
  const rows = settlementRows({ settlements: data.settlements, payouts: data.payouts, vendorId: data.vendorId });
  const p = page(rows, cursor, limit);
  return { settlements: p.items, nextCursor: p.nextCursor, total: p.total };
});

export const OPTIONS = preflight;
