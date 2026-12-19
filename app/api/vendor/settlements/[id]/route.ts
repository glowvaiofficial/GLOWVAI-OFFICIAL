import { VendorError } from "@/lib/vendor/errors";
import { perMinute, preflight, vendorRoute } from "@/lib/vendor/http";
import { SETTLEMENT_ORDERS_LIMIT, settlementOrders, settlementRows } from "@/lib/vendor/money";
import { loadMoney, loadOrdersById } from "@/lib/vendor/moneyStore";
import { loadVendor, operatorOf } from "@/lib/vendor/store";

export const dynamic = "force-dynamic";

const ID_RE = /^[A-Za-z0-9-]{3,40}$/;

// One of this store's payouts with the orders inside it. A settlement that belongs to another store answers NOT_FOUND.
export const GET = vendorRoute<{ id: string }>({ route: "settlement-detail", ip: perMinute(300), user: perMinute(30) }, async ({ me, params }) => {
  const id = String(params.id ?? "");
  if (!ID_RE.test(id)) throw new VendorError("NOT_FOUND", 404, "We could not find that payout.");
  const vendor = operatorOf(await loadVendor(me.uid));
  if (!vendor.approved) throw new VendorError("NOT_APPROVED", 403);
  const data = await loadMoney(me.uid);
  const settlement = settlementRows({ settlements: data.settlements, payouts: data.payouts, vendorId: data.vendorId }).find((s) => s.id === id);
  if (!settlement) throw new VendorError("NOT_FOUND", 404, "We could not find that payout.");
  const raw = data.settlements.find((d) => d.id === id);
  const allIds = Array.isArray(raw?.orderIds) ? (raw.orderIds as unknown[]).filter((x): x is string => typeof x === "string" && /^[A-Za-z0-9-]{6,40}$/.test(x)) : [];
  const ids = allIds.slice(0, SETTLEMENT_ORDERS_LIMIT);
  const orders = settlementOrders(ids, await loadOrdersById(ids), me.uid);
  return { settlement, orders, ordersTotal: allIds.length, ordersTruncated: allIds.length > ids.length };
});

export const OPTIONS = preflight;
