// Module 5: Inventory. The admin Inventory module reads the REAL stock (vendors/{uid}/vendorInventory, products.stock, the
// units held by open orders) and an admin adjustment writes those same fields, so the vendor API and the shop see it.
import { check, fs, get, sleep, vendorApi, shopApi } from '../lib.mjs';
import { approvedVendors, makeCustomer, placeOrder } from '../seed.mjs';

const M = 'M5 Inventory';
const SKU = 'p-inv-x';

export async function run(ctx) {
  for (const s of Object.values(ctx.staff)) s.autoStepUp = true; // stock writes now need the password re-entry
  const sa = ctx.staff.super_admin;
  const inv = ctx.staff.inventory;
  const sup = ctx.staff.support;
  const now = new Date().toISOString();

  // A product only this module uses, so other modules' orders and stores do not move its numbers.
  await fs.doc(`products/${SKU}`).set({ productName: 'Inventory Test Serum', brandName: 'GlowBrand', category: 'Serums', volume: '30 ml', pictures: ['https://example.com/p.jpg'], availability: ['COD'], brandPrice: 200, brandDiscount: 0, stock: 8, status: 'PUBLISHED', createdAt: now, updatedAt: now });
  const [V] = await approvedVendors(sa, [{ n: 51 }]);
  const vid = V.appId;
  await vendorApi('POST', '/status', V.idToken, { isOnline: true });
  const put = await vendorApi('PUT', '/inventory', V.idToken, { items: [{ productId: SKU, stock: 7, isAvailable: true }] });
  const customer = await makeCustomer('+919812345679');
  // Earlier modules place many orders from this address; the shop limits orders per minute (429), so wait and retry.
  const place = async (qty) => {
    for (let i = 0; i < 8; i += 1) {
      const r = await placeOrder(customer, [{ productId: SKU, quantity: qty }]);
      if (r.status !== 429) return r;
      await sleep(10000);
    }
    return placeOrder(customer, [{ productId: SKU, quantity: qty }]);
  };

  const rows = async () => { await sleep(450); return (await sa.rpc('listInventory')).result ?? []; };
  const vrow = (all) => all.find((r) => r.vendorId === vid && r.sku === SKU);
  const prow = (all) => all.find((r) => r.vendorId === 'PLATFORM' && r.sku === SKU);
  const vstock = async () => (await get(`vendors/${V.uid}/vendorInventory/${SKU}`))?.stock;
  const pstock = async () => (await get(`products/${SKU}`))?.stock;
  const free = (r) => Math.max(0, r.onHand - r.reserved - r.blocked - r.damaged - r.expired);

  // ---- Reading the real stock ----
  let all = await rows();
  let v = vrow(all);
  let p = prow(all);
  check(M, '5.01', "Admin listInventory shows the store's REAL line (set through the vendor API: 7), not an admin-only record", put.status === 200 && !!v && v.onHand === 7 && v.reserved === 0 && free(v) === 7 && v.source === 'vendor', JSON.stringify(v ?? null));
  check(M, '5.02', 'Admin listInventory shows the platform total the shop uses (products.stock = 8) beside the vendor stock 7', !!p && free(p) === 8 && p.source === 'platform' && !!v && v.onHand === 7, JSON.stringify({ platform: p ? { onHand: p.onHand, reserved: p.reserved } : null, vendor: v?.onHand }));
  check(M, '5.02b', 'Low-stock threshold and expiry columns are present (threshold defaults to 5, no expiry)', v?.safetyStock === 5 && v?.nextExpiry === null, JSON.stringify({ safety: v?.safetyStock, expiry: v?.nextExpiry }));
  check(M, '5.02c', 'Discrepancy shown: the shop lets customers order 8 but the store holds only 7', /8/.test(p?.discrepancy ?? '') && /7/.test(p?.discrepancy ?? ''), p?.discrepancy ?? 'none');
  check(M, '5.02d', 'Vendors who never touched the product add no row for it (one vendor row, one platform row)', all.filter((r) => r.sku === SKU).length === 2, `${all.filter((r) => r.sku === SKU).length} rows for ${SKU}`);

  // ---- Before the adjustment the shop refuses 13 (stock 12) ----
  const before13 = await place(9);
  check(M, '5.05e', 'Before the adjustment the shop refuses 9 units (platform stock 8)', before13.status !== 200 && before13.status !== 429, `${before13.status} ${before13.json?.error ?? before13.json?.message ?? ''}`.slice(0, 120));

  // ---- Adjust +10 ----
  const adj = await sa.rpc('adjustStock', vid, SKU, 10, 'Cycle count', 'x');
  check(M, '5.03', 'Admin adjustStock +10 works and returns the new on-hand (7 -> 17)', adj.ok && adj.result?.onHand === 17, adj.error ?? JSON.stringify(adj.result?.onHand));
  check(M, '5.04', 'Admin adjustment changes platform stock products.stock (8 -> 18)', (await pstock()) === 18, `products.stock ${await pstock()}`);
  check(M, '5.05', 'Admin adjustment changes the vendor stock line vendorInventory.stock (7 -> 17)', (await vstock()) === 17, `vendorInventory.stock ${await vstock()}`);
  const vlist = await vendorApi('GET', '/inventory', V.idToken);
  const vline = (vlist.json?.items ?? []).find((i) => i.productId === SKU);
  check(M, '5.05b', 'The vendor API (GET /api/vendor/inventory) returns the new quantity 17 at once', vline?.stock === 17, JSON.stringify(vline ?? vlist.status));
  const after13 = await place(9);
  const orderId = after13.json?.orderId;
  check(M, '5.05c', 'The shop now takes the order for 9 units (platform stock 18 -> 9)', after13.status === 200 && !!orderId && (await pstock()) === 9, `${after13.status} stock ${await pstock()}`);

  // ---- Reserved: the store accepts, its stock is reserved ----
  const acc = await vendorApi('POST', `/orders/${orderId}/accept`, V.idToken, {});
  all = await rows();
  v = vrow(all);
  p = prow(all);
  check(M, '5.11', 'After the vendor accepts: store stock 8, Inventory shows reserved 9, available 8, on hand 17', acc.status === 200 && (await vstock()) === 8 && v?.reserved === 9 && free(v) === 8 && v?.onHand === 17, JSON.stringify({ acc: acc.status, stock: await vstock(), reserved: v?.reserved, onHand: v?.onHand }));
  check(M, '5.11b', 'Platform row shows the same order as reserved (9) with 9 still orderable; the discrepancy now names 8', p?.reserved === 9 && free(p) === 9 && /8/.test(p?.discrepancy ?? ''), JSON.stringify({ reserved: p?.reserved, free: p && free(p), d: p?.discrepancy }));
  const resv = await sa.rpc('listReservations', vid, SKU);
  check(M, '5.11c', 'listReservations names the order holding the stock', (resv.result ?? []).some((o) => o.id === orderId), JSON.stringify((resv.result ?? []).map((o) => o.id)));

  // ---- Refusals: never below what is reserved ----
  const tooMuch = await sa.rpc('adjustStock', vid, SKU, -9, 'Remove more than is free', 'x');
  check(M, '5.12', 'Removing 9 when only 8 are free (9 are reserved) is refused and nothing changes', !tooMuch.ok && /free to remove/.test(tooMuch.error ?? '') && (await vstock()) === 8 && (await pstock()) === 9, `${tooMuch.error} stock ${await vstock()} platform ${await pstock()}`);
  const floor = await sa.rpc('adjustStock', vid, SKU, -1000, 'Too much', 'x');
  check(M, '5.07', 'Adjustment below the protected floor is refused', !floor.ok, floor.error);
  const noReason = await sa.rpc('adjustStock', vid, SKU, 1, '', 'x');
  check(M, '5.08', 'Adjustment without a reason is refused', !noReason.ok && /reason is required/i.test(noReason.error ?? '') && (await vstock()) === 8, noReason.error);
  const nonInt = await sa.rpc('adjustStock', vid, SKU, 1.5, 'Half unit', 'x');
  check(M, '5.12b', 'A fractional or zero quantity is refused', !nonInt.ok && !(await sa.rpc('adjustStock', vid, SKU, 0, 'Zero', 'x')).ok, nonInt.error);
  const noLine = await sa.rpc('adjustStock', vid, 'p-serum', 1, 'No line here', 'x');
  check(M, '5.12c', 'A store with no stock line for the product refuses (the line is created only by the store)', !noLine.ok && !(await get(`vendors/${V.uid}/vendorInventory/p-serum`)), noLine.error);

  // ---- Permission: only roles with stock.adjust ----
  const denied = [];
  for (const role of ['support', 'finance', 'auditor', 'analyst', 'delivery_manager', 'engineer']) {
    const r = await ctx.staff[role].rpc('adjustStock', vid, SKU, 1, 'nope', 'x');
    if (r.status !== 403) denied.push(`${role}:${r.status}`);
  }
  check(M, '5.09', 'Support, Finance, Auditor, Analyst, Delivery Manager and Engineer cannot adjust stock (403), nothing changes', denied.length === 0 && (await vstock()) === 8, `${denied.join(',') || 'all 403'} stock ${await vstock()}`);
  const sup2 = await sup.rpc('adjustStock', vid, SKU, 1, 'nope', 'x');
  check(M, '5.09b', 'The refusal names the missing permission', /Not permitted: .*stock\.adjust/.test(sup2.error ?? ''), `${sup2.status} ${sup2.error}`);
  const supAside = await sup.rpc('setAside', vid, SKU, 'blocked', 1, 'nope', 'x');
  const supCount = await sup.rpc('recordStockCount', vid, SKU, 10, 'nope', 'x');
  const supSafety = await sup.rpc('setSafetyStock', vid, SKU, 9, 'nope', 'x');
  check(M, '5.09c', 'Support is also refused set-aside, stock count and threshold changes', [supAside, supCount, supSafety].every((r) => r.status === 403), `${supAside.status}/${supCount.status}/${supSafety.status}`);
  const adj2 = await inv.rpc('adjustStock', vid, SKU, -2, 'Damaged in the store', 'x');
  check(M, '5.10', 'Inventory Manager can adjust stock (-2: store 8 -> 6, platform 9 -> 7)', adj2.ok && (await vstock()) === 6 && (await pstock()) === 7, adj2.error ?? `stock ${await vstock()} platform ${await pstock()}`);

  // ---- History and audit ----
  const mv = await sa.rpc('listMovements', vid, SKU);
  const m10 = (mv.result ?? []).find((m) => m.delta === 10);
  check(M, '5.06', 'Movement history records the adjustment with the actor, reason, before and after', !!m10 && m10.actor === sa.name && m10.reason === 'Cycle count' && m10.before === 7 && m10.after === 17, JSON.stringify(m10 ?? {}).slice(0, 220));
  const ledger = (await fs.collection('admin_stockMovements').where('vendorId', '==', vid).get()).docs.map((d) => d.data());
  const led10 = ledger.find((l) => l.delta === 10);
  check(M, '5.06b', 'An adjustment ledger document exists in admin_stockMovements (with the shop total before/after)', !!led10 && led10.platformBefore === 8 && led10.platformAfter === 18 && led10.kind === 'adjust', JSON.stringify(led10 ?? {}).slice(0, 220));
  const audit = (await fs.collection('admin_audit').where('action', '==', 'stock.adjust').get()).docs.map((d) => d.data());
  const aOk = audit.find((a) => a.outcome === 'SUCCESS' && a.actor === sa.name && a.entity === `${vid}/${SKU}`);
  check(M, '5.13', 'The adjustment is audited: signed-in actor (not the spoofed "x"), role, before 7 and after 17', !!aOk && aOk.before === '7' && aOk.after === '17' && aOk.role === 'super_admin', JSON.stringify(aOk ?? {}).slice(0, 240));
  const aSup = audit.find((a) => a.outcome === 'REJECTED' && a.actor === sup.name);
  const aNo = audit.find((a) => a.outcome === 'REJECTED' && a.actor === sa.name);
  check(M, '5.14', 'Refused attempts are audited too (Support refused by permission, Super Admin refused for no reason)', !!aSup && !!aNo, JSON.stringify({ sup: aSup?.detail, sa: aNo?.detail }).slice(0, 220));

  // ---- Low stock, set aside, count, expiry, platform total ----
  const th = await inv.rpc('setSafetyStock', vid, SKU, 6, 'Reorder level', 'x');
  all = await rows();
  v = vrow(all);
  check(M, '5.15', 'Low-stock threshold saved (6); available 6 is at or below it, so the row is low', th.ok && v?.safetyStock === 6 && free(v) <= v.safetyStock, JSON.stringify({ ok: th.ok, safety: v?.safetyStock, free: v && free(v) }));
  const aside = await inv.rpc('setAside', vid, SKU, 'blocked', 1, 'Recall check', 'x');
  all = await rows();
  v = vrow(all);
  check(M, '5.16', 'Set aside 1 (blocked): store stock 6 -> 5 and shop total 7 -> 6, so nobody can sell it; blocked 1, on hand unchanged', aside.ok && (await vstock()) === 5 && (await pstock()) === 6 && v?.blocked === 1 && v?.onHand === 15, aside.error ?? JSON.stringify({ stock: await vstock(), platform: await pstock(), blocked: v?.blocked, onHand: v?.onHand }));
  const tooManyAside = await inv.rpc('setAside', vid, SKU, 'damaged', 9, 'More than free', 'x');
  check(M, '5.16b', 'Setting aside more than the free units (reserved units cannot be set aside) is refused', !tooManyAside.ok, tooManyAside.error);
  const rel = await inv.rpc('releaseBlocked', vid, SKU, 1, 'Cleared', 'x');
  check(M, '5.16c', 'Releasing the blocked unit puts it back (store 6, shop 7)', rel.ok && (await vstock()) === 6 && (await pstock()) === 7, rel.error ?? `stock ${await vstock()} platform ${await pstock()}`);
  const cnt = await inv.rpc('recordStockCount', vid, SKU, 18, 'Shelf count', 'x');
  check(M, '5.17', 'A stock count of 18 against system 15 adds 3 to the real stock (store 9, shop 10) and is kept as a discrepancy', cnt.ok && (await vstock()) === 9 && (await pstock()) === 10 && ((await sa.rpc('listMovements', vid, SKU)).result ?? []).some((m) => /^Count discrepancy/.test(m.reason)), cnt.error ?? `stock ${await vstock()} platform ${await pstock()}`);
  const plat = await sa.rpc('adjustStock', 'PLATFORM', SKU, -1, 'Shop total correction', 'x');
  check(M, '5.18', 'A shop-total adjustment (vendor PLATFORM) changes only products.stock (10 -> 9); the store line stays 9', plat.ok && (await pstock()) === 9 && (await vstock()) === 9, plat.error ?? `platform ${await pstock()} store ${await vstock()}`);
  const exp = await inv.rpc('setExpiry', vid, SKU, '2027-03-31', 'Batch label', 'x');
  all = await rows();
  check(M, '5.19', 'Expiry date saved on the row (2027-03-31)', exp.ok && vrow(all)?.nextExpiry === '2027-03-31', exp.error ?? vrow(all)?.nextExpiry);

  // ---- Cancelling the order gives the reserved units back (existing release path) ----
  const canc = await sa.rpc('cancelOrder', orderId, 'Customer asked', 'x');
  all = await rows();
  v = vrow(all);
  check(M, '5.20', 'Staff cancellation releases the reservation: store stock 9 -> 18, reserved 0 in Inventory', canc.ok && (await vstock()) === 18 && v?.reserved === 0, canc.error ?? JSON.stringify({ stock: await vstock(), reserved: v?.reserved }));
  const mvAll = (await sa.rpc('listMovements')).result ?? [];
  check(M, '5.21', 'Movement list without a filter returns the newest entries first', mvAll.length >= 5 && mvAll[0].at >= mvAll[mvAll.length - 1].at, `${mvAll.length} entries`);
}
