import { VendorError, invalid } from "@/lib/vendor/errors";
import { perMinute, preflight, vendorRoute } from "@/lib/vendor/http";
import { computeStatement, parseMonth } from "@/lib/vendor/money";
import { loadMoney } from "@/lib/vendor/moneyStore";
import { loadVendor, operatorOf } from "@/lib/vendor/store";

export const dynamic = "force-dynamic";

// Monthly statement (?month=YYYY-MM, IST months, default this month): delivered orders, gross sales, returns, net and the
// payouts received. GlowVai adds no tax to customer bills, so there are no GST or TCS figures.
export const GET = vendorRoute({ route: "statement", ip: perMinute(300), user: perMinute(20) }, async ({ req, me }) => {
  const m = parseMonth(new URL(req.url).searchParams.get("month"), Date.now());
  if (!m) throw invalid("Choose a month like 2026-12.");
  const vendor = operatorOf(await loadVendor(me.uid));
  if (!vendor.approved) throw new VendorError("NOT_APPROVED", 403);
  const data = await loadMoney(me.uid);
  return { ...computeStatement({ ...data, month: m.month, from: m.from, to: m.to }) };
});

export const OPTIONS = preflight;
