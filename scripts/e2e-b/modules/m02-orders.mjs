// Module 2: customer order -> pincode-matched vendor offer -> atomic accept -> pack -> ready for pickup -> admin sees every
// status; admin re-offer / retry; admin ready-for-pickup / pickup token / out-for-delivery versus the shop order status.
import { check, get, sleep, vendorApi, shopApi } from '../lib.mjs';
import { approvedVendors, makeCustomer, placeOrder, seedProducts } from '../seed.mjs';

const M = 'M2 Orders';

export async function run(ctx) {
  const sa = ctx.staff.super_admin;
  await seedProducts();
  const [V1, V2, V3, V4] = await approvedVendors(sa, [
    { n: 11 }, // serves 560001
    { n: 12 }, // serves 560001
    { n: 13, over: { pincode: '110001', servicePincodes: ['110001'] } }, // other city
    { n: 14 }, // stays offline
  ]);
  ctx.ordV = { V1, V2, V3, V4 };
  for (const v of [V1, V2, V3]) {
    await vendorApi('POST', '/status', v.idToken, { isOnline: true });
    await vendorApi('PUT', '/inventory', v.idToken, { items: [{ productId: 'p-serum', stock: 10, isAvailable: true }, { productId: 'p-cream', stock: 10, isAvailable: true }] });
  }
  await vendorApi('PUT', '/inventory', V4.idToken, { items: [{ productId: 'p-serum', stock: 10, isAvailable: true }] });
  const customer = await makeCustomer('+919812345678');
  ctx.customer = customer;

  // ---- Place the order ----
  const placed = await placeOrder(customer, [{ productId: 'p-serum', quantity: 2 }, { productId: 'p-cream', quantity: 1 }]);
  const orderId = placed.json?.orderId;
  check(M, '2.01', 'Customer (phone-verified) places a COD order', placed.status === 200 && !!orderId, `status ${placed.status} ${orderId ?? placed.text.slice(0, 120)}`);
  const doc = await get(`orders/${orderId}`);
  check(M, '2.02', 'Order doc: PLACED, no vendor yet, priced from the catalogue (500x2 + 300 = 1300 items)', doc?.status === 'PLACED' && doc?.vendorId === null && doc?.pricing?.itemTotal === 1300, JSON.stringify({ s: doc?.status, v: doc?.vendorId, itemTotal: doc?.pricing?.itemTotal, fee: doc?.pricing?.deliveryFee }));
  const prod = await get('products/p-serum');
  check(M, '2.03', 'Platform stock reserved at order time (p-serum 20 -> 18)', prod?.stock === 18, `stock ${prod?.stock}`);

  // ---- Offer routing ----
  const o1 = await vendorApi('GET', '/orders?since=0', V1.idToken);
  const o2 = await vendorApi('GET', '/orders?since=0', V2.idToken);
  const o3 = await vendorApi('GET', '/orders?since=0', V3.idToken);
  const hasOffer = (r) => (r.json?.offers ?? []).some((o) => o.orderId === orderId);
  check(M, '2.04', 'Offered to the pincode-matched online vendors V1 and V2', hasOffer(o1) && hasOffer(o2), `V1 ${hasOffer(o1)} V2 ${hasOffer(o2)} (status ${o1.status}/${o2.status})`);
  check(M, '2.05', 'NOT offered to the vendor serving another pincode (V3)', o3.status === 200 && !hasOffer(o3), `V3 sees offer: ${hasOffer(o3)}`);
  const o4 = await vendorApi('GET', '/orders?since=0', V4.idToken);
  check(M, '2.06', 'NOT offered to an offline vendor (V4)', !hasOffer(o4), `V4 sees offer: ${hasOffer(o4)}`);
  const offerView = (o1.json?.offers ?? []).find((o) => o.orderId === orderId);
  const leak = JSON.stringify(offerView ?? {});
  check(M, '2.07', 'Offer shows no customer phone, address or userId (privacy)', !/9812345678|MG Road|userId|Indiranagar|Near park/.test(leak), leak.slice(0, 160));

  // ---- Admin sees it ----
  const adminOrders = async () => (await sa.rpc('listOrders')).result ?? [];
  const find = async () => (await adminOrders()).find((o) => o.id === orderId);
  let ao = await find();
  check(M, '2.08', 'Admin Orders list shows the order, fulfilment CREATED, total 1300+fee', !!ao && ao.fulfilment === 'CREATED', JSON.stringify({ f: ao?.fulfilment, total: ao?.total, items: ao?.items?.length }));
  const sync = async () => { await sa.rpc('addOrderNote', orderId, 'sync', 'x'); return find(); };

  // ---- Atomic accept: two vendors race ----
  const [a1, a2] = await Promise.all([vendorApi('POST', `/orders/${orderId}/accept`, V1.idToken, {}), vendorApi('POST', `/orders/${orderId}/accept`, V2.idToken, {})]);
  const wins = [a1, a2].filter((r) => r.status === 200).length;
  const lost = [a1, a2].filter((r) => r.status === 409 && r.json?.code === 'ORDER_ALREADY_ASSIGNED').length;
  check(M, '2.09', 'Atomic accept: two vendors race, exactly one wins, the other gets ORDER_ALREADY_ASSIGNED', wins === 1 && lost === 1, `V1 ${a1.status} ${a1.json?.code ?? ''}; V2 ${a2.status} ${a2.json?.code ?? ''}`);
  const winner = a1.status === 200 ? V1 : V2;
  const loser = winner === V1 ? V2 : V1;
  ctx.ordWinner = winner;
  const accDoc = await get(`orders/${orderId}`);
  check(M, '2.10', 'Order doc: VENDOR_ACCEPTED with vendorUid and stockReservation', accDoc?.status === 'VENDOR_ACCEPTED' && accDoc?.vendorUid === winner.uid && !!accDoc?.stockReservation, JSON.stringify({ s: accDoc?.status, vu: accDoc?.vendorUid, res: !!accDoc?.stockReservation }));
  const inv = await get(`vendors/${winner.uid}/vendorInventory/p-serum`);
  check(M, '2.11', "Winner's vendor stock decremented (10 -> 8)", inv?.stock === 8, `stock ${inv?.stock}`);
  const loserInv = await get(`vendors/${loser.uid}/vendorInventory/p-serum`);
  check(M, '2.12', "Loser's stock untouched (10)", loserInv?.stock === 10, `stock ${loserInv?.stock}`);
  const loserList = await vendorApi('GET', '/orders?since=0', loser.idToken);
  check(M, '2.13', 'Order disappears from the losing vendor\'s offers', !(loserList.json?.offers ?? []).some((o) => o.orderId === orderId), '');
  ao = await sync();
  check(M, '2.14', 'Admin sees ASSIGNED after vendor accepts (offeredTo carries the vendor)', ao?.fulfilment === 'ASSIGNED', `fulfilment ${ao?.fulfilment}, offeredTo ${JSON.stringify(ao?.offeredTo)}`);

  // ---- Pack ----
  const badPack = await vendorApi('POST', `/orders/${orderId}/packed`, winner.idToken, { checkedProductIds: ['p-serum'] });
  check(M, '2.15', 'Pack refused until every item is ticked (ITEMS_NOT_CHECKED)', badPack.status === 400 && badPack.json?.code === 'ITEMS_NOT_CHECKED', `${badPack.status} ${badPack.json?.code}`);
  const pack = await vendorApi('POST', `/orders/${orderId}/packed`, winner.idToken, { checkedProductIds: ['p-serum', 'p-cream'] });
  check(M, '2.16', 'Vendor packs the order', pack.status === 200, `${pack.status} ${pack.json?.code ?? ''}`);
  ao = await sync();
  check(M, '2.17', 'Admin sees PREPARING (shop PACKED)', ao?.fulfilment === 'PREPARING', `fulfilment ${ao?.fulfilment}`);
  const cView1 = await shopApi('GET', '/orders', customer.idToken);
  const cOrder1 = (cView1.json?.orders ?? []).find((o) => o.orderId === orderId);
  check(M, '2.18', 'Customer /api/shop/orders shows the shop status PACKED', cOrder1?.status === 'PACKED', cOrder1?.status);

  // ---- Admin pickup actions at PREPARING: do they reach the shop? ----
  const orderBefore = await get(`orders/${orderId}`);
  const ready = await sa.rpc('markReadyForPickup', orderId, 'x');
  check(M, '2.19', 'Admin markReadyForPickup accepted (issues a pickup token)', ready.ok && typeof ready.result?.token === 'string', ready.error ?? `token ${ready.result?.token ? 'issued' : 'none'}`);
  const orderAfterReady = await get(`orders/${orderId}`);
  check(M, '2.20', 'Admin markReadyForPickup updates the SHOP order status (READY_FOR_PICKUP)', orderAfterReady?.status === 'READY_FOR_PICKUP', `shop orders.status stays ${orderAfterReady?.status}; admin overlay fulfilment=${(await get(`admin_orders/${orderId}`))?.fulfilment}`, { gap: true });
  const cView2 = await shopApi('GET', '/orders', customer.idToken);
  const cOrder2 = (cView2.json?.orders ?? []).find((o) => o.orderId === orderId);
  check(M, '2.21', 'Customer sees READY_FOR_PICKUP after the admin action', cOrder2?.status === 'READY_FOR_PICKUP', `customer still sees ${cOrder2?.status}`, { gap: true });
  const vList = await vendorApi('GET', '/orders?since=0', winner.idToken);
  const vOrder = (vList.json?.orders ?? []).find((o) => o.orderId === orderId);
  check(M, '2.22', 'Vendor app sees the admin ready-for-pickup', vOrder?.status === 'READY_FOR_PICKUP' || vOrder?.vendorStatus === 'READY_FOR_PICKUP', `vendor sees status ${vOrder?.status}/${vOrder?.vendorStatus}`, { gap: true });
  const ver = await sa.rpc('verifyPickupToken', orderId, ready.result?.token ?? 'x', 'x');
  check(M, '2.23', 'Admin verifyPickupToken works against the admin token', ver.ok, ver.error ?? '');
  const orderAfterVerify = await get(`orders/${orderId}`);
  // By design the pickup check is a staff checkpoint: it does not send the order out. The shop order goes OUT_FOR_DELIVERY when
  // the partner takes it (the rider's start, or the admin's markOutForDelivery with a partner, tested in m03: 3.16b to 3.16e).
  // Moving the shop to OUT_FOR_DELIVERY here would send an order out with nobody assigned to deliver it.
  const aoVerified = await find();
  check(M, '2.24', 'verifyPickupToken records the pickup in the admin (PICKED_UP) and leaves the SHOP order READY_FOR_PICKUP (out for delivery needs a partner)', orderAfterVerify?.status === 'READY_FOR_PICKUP' && aoVerified?.fulfilment === 'PICKED_UP', `shop status ${orderAfterVerify?.status}; admin ${aoVerified?.fulfilment}`);
  const ofd = await sa.rpc('markOutForDelivery', orderId, 'x');
  const orderAfterOfd = await get(`orders/${orderId}`);
  const ofdEvent = (orderAfterOfd?.events ?? []).some((e) => /out for delivery/i.test(e.event ?? ''));
  check(M, '2.25', 'Admin markOutForDelivery with NO delivery partner is refused and the shop order is unchanged (by design); with a partner it moves the shop order (m03 3.16d)', !ofd.ok && /delivery partner/i.test(ofd.error ?? '') && orderAfterOfd?.status === 'READY_FOR_PICKUP' && !ofdEvent, `ok=${ofd.ok} ${ofd.error ?? ''}; shop status ${orderAfterOfd?.status}; event added=${ofdEvent}`);
  ctx.extra = { ...(ctx.extra ?? {}), pickupQuantified: { adminActions: ['markReadyForPickup', 'verifyPickupToken', 'markOutForDelivery'], shopStatusAfterAll: orderAfterOfd?.status, shopEventsAdded: (orderAfterOfd?.events?.length ?? 0) - (orderBefore?.events?.length ?? 0) } };

  // ---- Vendor ready route (the real source of truth) ----
  const vReady = await vendorApi('POST', `/orders/${orderId}/ready`, winner.idToken, {});
  const readyDoc = await get(`orders/${orderId}`);
  check(M, '2.26', 'Vendor marks ready for pickup (the route that owns the status)', vReady.status === 200 && readyDoc?.status === 'READY_FOR_PICKUP', `${vReady.status} ${vReady.json?.code ?? ''}; shop status ${readyDoc?.status}`);
  ao = await sync();
  // The vendor's ready call is a repeat (the shop was already READY_FOR_PICKUP), so nothing moved. The admin keeps its own
  // verified-pickup checkpoint (PICKED_UP) while the shop still says READY_FOR_PICKUP; once the shop moves on the admin follows
  // (m03 3.16c).
  check(M, '2.27', 'Admin shows the verified pickup (PICKED_UP) while the shop is READY_FOR_PICKUP; the vendor ready call is a harmless repeat', ao?.fulfilment === 'PICKED_UP' && readyDoc?.status === 'READY_FOR_PICKUP', `admin ${ao?.fulfilment}; shop ${readyDoc?.status}`);
  ctx.readyOrderId = orderId;

  // ---- Admin read cache staleness (record) ----
  await vendorApi('POST', `/orders/${orderId}/decline`, loser.idToken, { reason: 'OTHER' }); // no-op error expected
  const stale = (await find());
  check(M, '2.28', 'Admin read cache: a change by another app can lag up to 60 s without an admin write', true, `admin still shows ${stale?.fulfilment}`, { info: true });

  // ---- Second order: decline, re-offer, retry ----
  const p2 = await placeOrder(customer, [{ productId: 'p-cream', quantity: 1 }]);
  const order2 = p2.json?.orderId;
  const dec = await vendorApi('POST', `/orders/${order2}/decline`, V1.idToken, { reason: 'OUT_OF_STOCK' });
  check(M, '2.29', 'Vendor can decline an offer (it then leaves their list, stays for others)', dec.status === 200, `${dec.status} ${dec.json?.code ?? ''}`);
  const v1After = await vendorApi('GET', '/orders?since=0', V1.idToken);
  const v2After = await vendorApi('GET', '/orders?since=0', V2.idToken);
  check(M, '2.30', 'After decline: not in V1 offers, still offered to V2', !(v1After.json?.offers ?? []).some((o) => o.orderId === order2) && (v2After.json?.offers ?? []).some((o) => o.orderId === order2), '');
  await sa.rpc('addOrderNote', order2, 'sync', 'x');
  const re = await sa.rpc('reofferOrder', order2, V2.appId, 'Re-offer test', 'x');
  check(M, '2.31', 'Admin reofferOrder to a pincode-matched vendor', re.ok, re.error ?? 'ok');
  const retry = await sa.rpc('retryMatching', order2, 'Retry test', 'x');
  check(M, '2.32', 'Admin retryMatching finds a vendor', retry.ok, retry.error ?? 'ok');
  const doc2 = await get(`orders/${order2}`);
  check(M, '2.33', 'Admin re-offer/retry has any effect on the shop order or the vendor offer pool', doc2?.vendorId === V2.uid || doc2?.dispatch?.reoffered === true, `shop order vendorId=${doc2?.vendorId}, dispatch=${JSON.stringify(doc2?.dispatch ?? null)}`);
  // Retry cleared the target and every decline: the store that declined (V1) sees the order again.
  const v1Retry = await vendorApi('GET', '/orders?since=0', V1.idToken);
  check(M, '2.32b', 'After retryMatching the store that declined sees the order again (declinedBy cleared, no target)', (v1Retry.json?.offers ?? []).some((o) => o.orderId === order2) && !doc2?.dispatch?.targetVendorUid && (doc2?.dispatch?.declinedBy ?? []).length === 0, JSON.stringify(doc2?.dispatch));
  // A targeted re-offer holds the order for one store.
  const re2 = await sa.rpc('reofferOrder', order2, V2.appId, 'Hold for V2', 'x');
  const v1Held = await vendorApi('GET', '/orders?since=0', V1.idToken);
  const v2Held = await vendorApi('GET', '/orders?since=0', V2.idToken);
  const doc2b = await get(`orders/${order2}`);
  check(M, '2.33b', 'Targeted re-offer: only the chosen store (V2) sees the order, others do not', re2.ok && (v2Held.json?.offers ?? []).some((o) => o.orderId === order2) && !(v1Held.json?.offers ?? []).some((o) => o.orderId === order2) && doc2b?.dispatch?.targetVendorUid === V2.uid, `${re2.error ?? ''} target=${doc2b?.dispatch?.targetVendorUid}`);
  const reBad = await sa.rpc('reofferOrder', order2, V3.appId, 'Wrong pincode', 'x');
  check(M, '2.33c', 'Re-offer to a store that does not serve the pincode is refused', !reBad.ok && /does not serve/.test(reBad.error ?? ''), reBad.error ?? 'accepted');
  await sa.rpc('retryMatching', order2, 'Open it again', 'x');

  // ---- Admin cancel: the one connected order action ----
  const p3 = await placeOrder(customer, [{ productId: 'p-cream', quantity: 2 }]);
  const order3 = p3.json?.orderId;
  const stockBefore = (await get('products/p-cream'))?.stock;
  await sa.rpc('addOrderNote', order3, 'sync', 'x');
  const canc = await sa.rpc('cancelOrder', order3, 'Customer asked', 'x');
  check(M, '2.34', 'Admin cancelOrder accepted', canc.ok, canc.error ?? '');
  const cdoc = await get(`orders/${order3}`);
  const stockAfter = (await get('products/p-cream'))?.stock;
  check(M, '2.35', 'Cancel writes status CANCELLED on the shop order', cdoc?.status === 'CANCELLED', cdoc?.status);
  check(M, '2.36', 'Cancel returns platform stock (+2)', stockAfter === stockBefore + 2, `stock ${stockBefore} -> ${stockAfter}`);
  const cView3 = await shopApi('GET', '/orders', customer.idToken);
  check(M, '2.37', 'Customer sees CANCELLED', (cView3.json?.orders ?? []).find((o) => o.orderId === order3)?.status === 'CANCELLED', '');
  const vcancel = await vendorApi('POST', `/orders/${order3}/accept`, V1.idToken, {});
  check(M, '2.38', 'Vendor cannot accept a staff-cancelled order (ORDER_CANCELLED / not offered)', vcancel.status >= 400, `${vcancel.status} ${vcancel.json?.code ?? ''}`);
  ctx.orders = { orderId, order2, order3 };
}
