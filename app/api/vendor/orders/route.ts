import { offerPoolStart } from "@/lib/vendor/offerPool";
import { db } from "@/lib/shop/server";
import { VendorError, invalid } from "@/lib/vendor/errors";
import { perMinute, preflight, vendorRoute } from "@/lib/vendor/http";
import { isMine, isOfferFor, toVendorOrder, type VendorOrder } from "@/lib/vendor/orders";
import { ordersWithStock, splitByStock, type MissingLine } from "@/lib/vendor/offerStock";
import { flowContextFor } from "@/lib/vendor/orderContext";
import { applicationRef, loadVendor, operatorOf, patchCachedApplication } from "@/lib/vendor/store";
import { needsPresenceRefresh } from "@/lib/vendor/presence";
import { parseSince } from "@/lib/vendor/validation";
import { runAfter } from "@/lib/shop/timing";
import { drainPushOutbox } from "@/lib/shop/pushOutbox";
import { sweepWaitingOrders } from "@/lib/shop/waitingOrders";

export const dynamic = "force-dynamic";

type Doc = Record<string, unknown>;

const MY_ORDERS_LIMIT = 50;
const OFFERS_LIMIT = 30;
const CHANGES_LIMIT = 60;
// On a full load, staff cancellations (admin_orders overlay) are checked for this many of my open orders.
const OVERLAY_CHECK_LIMIT = 10;
const OPEN_STATUSES = new Set(["VENDOR_ACCEPTED", "PACKED", "READY_FOR_PICKUP"]);
// Always sent on a full load, however many orders came after them.
const LIVE_STATUSES = [...OPEN_STATUSES, "OUT_FOR_DELIVERY", "DELIVERY_FAILED"];

const byNewest = (a: VendorOrder, b: VendorOrder) => b.updatedAt - a.updatedAt;

/** Orders waiting in this store's area that it cannot fill from its own stock: the reference, the age and what is missing.
 *  Never the customer, the address or the contact. At most UNFILLABLE_LIMIT, newest first. */
const UNFILLABLE_LIMIT = 5;
type Unfillable = { orderId: string; reference: string; placedAt: number; missing: MissingLine[] };
function unfillableOf(blocked: { item: { id: string; data: () => unknown }; missing: MissingLine[] }[]): Unfillable[] {
  return blocked
    .map((b) => ({ orderId: b.item.id, reference: b.item.id, placedAt: Number((b.item.data() as Doc).createdAt) || 0, missing: b.missing }))
    .sort((a, b) => b.placedAt - a.placedAt)
    .slice(0, UNFILLABLE_LIMIT);
}

// The vendor's orders and current offers. since=0 (or absent): full lists, the client replaces its own.
// since>0: only orders changed after `since`; the client merges them and drops the ids in `removed`.
export const GET = vendorRoute({ route: "orders", ip: perMinute(600), user: perMinute(60) }, async ({ req, me }) => {
  const since = parseSince(req.nextUrl.searchParams.get("since"));
  if (!since.ok) throw invalid(since.error, { field: since.field });
  // Orders no store has taken yet are offered again. After the answer, at most every 30 s.
  void runAfter("waiting sweep", () => sweepWaitingOrders(db()));
  void runAfter("push outbox", () => drainPushOutbox());

  let vendor = operatorOf(await loadVendor(me.uid));
  if (!vendor.canOperate && !vendor.approved) throw new VendorError("NOT_APPROVED", 403);

  const store = db();
  const orders = store.collection("orders");
  const serverTime = Date.now();
  const waitingOrders = () =>
    orders.where("status", "==", "PLACED").where("vendorId", "==", null).orderBy("__name__").startAt(offerPoolStart(serverTime)).limit(OFFERS_LIMIT).get();
  // This poll proves the store is present: refresh its last-seen time so offers do not depend on the separate heartbeat.
  if (needsPresenceRefresh(vendor, serverTime)) {
    const patch = { lastSeenAt: serverTime };
    await applicationRef(me.uid).update(patch);
    patchCachedApplication(me.uid, patch);
    vendor = operatorOf(await loadVendor(me.uid));
  }
  const offersOn = vendor.canOperate && vendor.isOnline;
  const record = await loadVendor(me.uid);

  if (since.value > 0) {
    // The open offers are read every time too: an order that was filtered out earlier (the store was stale or offline, or
    // its stock was added later) has not "changed", so the changes query alone would never bring it back.
    const [snap, poolSnap] = await Promise.all([
      orders.where("updatedAt", ">", since.value).orderBy("updatedAt").limit(CHANGES_LIMIT).get(),
      offersOn ? waitingOrders() : Promise.resolve(null),
    ]);
    // More changes than one page: fall through to a full load rather than miss any.
    if (snap.size < CHANGES_LIMIT) {
      const result = { serverTime, offers: [] as VendorOrder[], orders: [] as VendorOrder[], removed: [] as string[], full: false };
      const seen = new Set<string>();
      const ctx = await flowContextFor(record, snap.docs.map((d) => d.data() as Doc));
      const changedOffers: typeof snap.docs = [];
      for (const d of snap.docs) {
        const o = d.data() as Doc;
        seen.add(d.id);
        if (isMine(o, me.uid)) result.orders.push(toVendorOrder(o, { uid: me.uid, isOffer: false, orderId: d.id, context: ctx(o) }));
        else if (offersOn && isOfferFor(o, vendor, serverTime)) changedOffers.push(d);
        else result.removed.push(d.id);
      }
      const inStock = new Set((await ordersWithStock(me.uid, changedOffers.map((x) => ({ order: x.data() as Doc, item: x.id })))));
      for (const d of changedOffers) {
        const o = d.data() as Doc;
        if (inStock.has(d.id)) result.offers.push(toVendorOrder(o, { uid: me.uid, isOffer: true, orderId: d.id, context: ctx(o) }));
        else result.removed.push(d.id);
      }
      // The whole waiting pool decides the "cannot fill" list (it is a current snapshot, not a change list).
      const waiting = (poolSnap?.docs ?? []).filter((d) => isOfferFor(d.data() as Doc, vendor, serverTime));
      const split = await splitByStock(me.uid, waiting.map((x) => ({ order: x.data() as Doc, item: x })));
      for (const d of split.fillable) {
        if (seen.has(d.id)) continue;
        const o = d.data() as Doc;
        result.offers.push(toVendorOrder(o, { uid: me.uid, isOffer: true, orderId: d.id, context: ctx(o) }));
      }
      result.offers.sort(byNewest);
      result.orders.sort(byNewest);
      return { ...result, unfillable: unfillableOf(split.blocked) };
    }
  }

  // Order numbers begin with their day, so reading them backwards gives the newest first.
  const [newest, live, poolSnap] = await Promise.all([
    orders.where("vendorUid", "==", me.uid).orderBy("__name__", "desc").limit(MY_ORDERS_LIMIT).get(),
    orders.where("vendorUid", "==", me.uid).where("status", "in", LIVE_STATUSES).limit(MY_ORDERS_LIMIT).get(),
    offersOn ? waitingOrders() : Promise.resolve(null),
  ]);
  const mineDocs = [...new Map([...live.docs, ...newest.docs].map((d) => [d.id, d])).values()];

  // Staff cancellations are stored in the admin overlay; check it for my open orders only (a few reads at most).
  const open = mineDocs.filter((d) => OPEN_STATUSES.has(String(d.get("status")))).slice(0, OVERLAY_CHECK_LIMIT);
  const overlays = new Map<string, Doc>();
  if (open.length) {
    const snaps = await store.getAll(...open.map((d) => store.collection("admin_orders").doc(d.id)));
    for (const s of snaps) if (s.exists) overlays.set(s.id, s.data() as Doc);
  }

  const ctx = await flowContextFor(record, mineDocs.map((d) => d.data() as Doc));
  const mine = mineDocs.map((d) => toVendorOrder(d.data() as Doc, { uid: me.uid, isOffer: false, overlay: overlays.get(d.id), orderId: d.id, context: ctx(d.data() as Doc) }));
  const open2 = (poolSnap?.docs ?? []).filter((d) => isOfferFor(d.data() as Doc, vendor, serverTime));
  const split = await splitByStock(me.uid, open2.map((x) => ({ order: x.data() as Doc, item: x })));
  const offers = split.fillable
    .map((d) => toVendorOrder(d.data() as Doc, { uid: me.uid, isOffer: true, orderId: d.id, context: ctx(d.data() as Doc) }));
  return { serverTime, offers: offers.sort(byNewest), orders: mine.sort(byNewest), removed: [], full: true, unfillable: unfillableOf(split.blocked) };
});

export const OPTIONS = preflight;
