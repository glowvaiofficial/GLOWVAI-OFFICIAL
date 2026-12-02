// Module 5: Inventory. Admin stock adjustments versus platform stock (products.stock) and vendor stock
// (vendors/{uid}/vendorInventory).
import { check, fs, get, refresh } from '../lib.mjs';
import { seedProducts } from '../seed.mjs';

const M = 'M5 Inventory';

export async function run(ctx) {
  const sa = ctx.staff.super_admin;
  await seedProducts();
  const uid = 'inv-vendor-uid';
  const vid = `VAPP-${uid}`;
  await fs.doc(`vendors/${uid}/vendorInventory/p-serum`).set({ productId: 'p-serum', variantId: null, stock: 7, isAvailable: true, updatedAt: Date.now(), lastRestockedAt: Date.now() });
  // The admin Inventory module reads admin_inventory only; seed the record the screen would adjust.
  await fs.doc(`admin_inventory/${vid}|p-serum`).set({ id: `${vid}|p-serum`, vendorId: vid, sku: 'p-serum', onHand: 50, reserved: 0, blocked: 0, damaged: 0, expired: 0, safetyStock: 5, updatedAt: new Date().toISOString(), nextExpiry: null });

  await refresh(sa);
  const list = await sa.rpc('listInventory');
  const rows = list.result ?? [];
  check(M, '5.01', 'Admin listInventory shows the seeded admin record', rows.some((r) => r.vendorId === vid && r.sku === 'p-serum' && r.onHand === 50), `rows ${rows.length}`);
  check(M, '5.02', "Admin listInventory shows the vendor's REAL stock (vendorInventory p-serum = 7) or the platform stock (20)", rows.some((r) => r.onHand === 7 || r.onHand === 20), `admin rows: ${JSON.stringify(rows.map((r) => ({ v: r.vendorId, sku: r.sku, onHand: r.onHand })))} - real vendor stock 7 and platform stock 20 are not read`, { gap: true });
  const adj = await sa.rpc('adjustStock', vid, 'p-serum', 10, 'Cycle count', 'x');
  check(M, '5.03', 'Admin adjustStock +10 changes the admin record (50 -> 60)', adj.ok && adj.result?.onHand === 60, adj.error ?? adj.result?.onHand);
  const shop = await get('products/p-serum');
  const vend = await get(`vendors/${uid}/vendorInventory/p-serum`);
  check(M, '5.04', 'Admin adjustment changes platform stock products.stock (20 -> 30)', shop?.stock === 30, `products.stock stays ${shop?.stock}`, { gap: true });
  check(M, '5.05', 'Admin adjustment changes the vendor stock line (7 -> 17)', vend?.stock === 17, `vendorInventory.stock stays ${vend?.stock}`, { gap: true });
  const mv = await sa.rpc('listMovements', vid, 'p-serum');
  check(M, '5.06', 'Movement history records the adjustment with the actor', (mv.result ?? []).some((m) => m.actor === sa.name && m.delta === 10 || m.qty === 10), JSON.stringify((mv.result ?? [])[0] ?? {}).slice(0, 200));
  const floor = await sa.rpc('adjustStock', vid, 'p-serum', -1000, 'Too much', 'x');
  check(M, '5.07', 'Adjustment below the protected floor is refused', !floor.ok, floor.error);
  const noReason = await sa.rpc('adjustStock', vid, 'p-serum', 1, '', 'x');
  check(M, '5.08', 'Adjustment without a reason is refused', !noReason.ok, noReason.error);
  const sup = await ctx.staff.support.rpc('adjustStock', vid, 'p-serum', 1, 'nope', 'x');
  check(M, '5.09', 'Support role cannot adjust stock (403)', sup.status === 403, `${sup.status} ${sup.error}`);
  const inv = await ctx.staff.inventory.rpc('adjustStock', vid, 'p-serum', -2, 'Damaged', 'x');
  check(M, '5.10', 'Inventory Manager can adjust stock', inv.ok, inv.error ?? '');
}
