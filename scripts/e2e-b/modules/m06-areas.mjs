// Module 6: Service Areas. Admin area changes versus serviceability, order placement and vendor matching.
import { check, get, http, SHOP_URL, vendorApi } from '../lib.mjs';
import { makeCustomer, placeOrder, seedProducts } from '../seed.mjs';

const M = 'M6 Service areas';

export async function run(ctx) {
  const sa = ctx.staff.super_admin;
  await seedProducts();
  const area = 'Indiranagar E2E';
  const cr = await sa.rpc('createServiceArea', area, 'Bengaluru', ['560077'], '09:00 to 21:00', 'New area', 'x');
  check(M, '6.01', 'Admin createServiceArea (starts closed)', cr.ok && cr.result?.acceptingOrders === false, cr.error ?? '');
  const doc = await get(`admin_serviceAreas/${area}`);
  check(M, '6.02', 'Saved in admin_serviceAreas', !!doc && doc.pincodes?.includes('560077'), JSON.stringify(doc).slice(0, 120));
  const open = await sa.rpc('setAcceptingOrders', area, true, 'Open it', 'x');
  check(M, '6.03', 'Open the area', open.ok && open.result?.acceptingOrders === true, open.error ?? '');
  const bad = await sa.rpc('createServiceArea', 'X', 'Y', ['12'], '', 'bad', 'x');
  check(M, '6.04', 'Invalid pincode refused', !bad.ok, bad.error);
  const pause = await sa.rpc('setAcceptingOrders', area, false, 'Pause for test', 'x');
  check(M, '6.05', 'Pause the area (acceptingOrders false)', pause.ok && pause.result?.acceptingOrders === false, pause.error ?? '');
  const prev = await sa.rpc('previewServiceability', '560077', 'p-serum', 1, 'x');
  check(M, '6.06', 'Admin previewServiceability reports the paused area as not serviceable', prev.ok && prev.result?.standard?.available === false, JSON.stringify(prev.result?.standard ?? prev.error).slice(0, 160));

  // The shop and the vendor matching: do they consult the paused area?
  const cust = await makeCustomer('+919812340077');
  const order = await placeOrder(cust, [{ productId: 'p-serum', quantity: 1 }], '560077');
  check(M, '6.07', 'Shop refuses an order to a PAUSED admin area (560077)', order.status !== 200, `order status ${order.status} ${order.json?.orderId ?? order.json?.error ?? ''}: the shop accepted it`, { gap: true });
  const unknown = await placeOrder(await makeCustomer('+919812340078'), [{ productId: 'p-serum', quantity: 1 }], '999999');
  check(M, '6.08', 'Shop refuses an order to a pincode no admin area covers (999999)', unknown.status !== 200, `order status ${unknown.status}: the shop accepted it`, { gap: true });
  if (ctx.ordV) {
    const { V1 } = ctx.ordV;
    const off = await vendorApi('GET', '/orders?since=0', V1.idToken);
    check(M, '6.09', 'Vendor matching ignores admin areas: vendor routing is by servicePincodes only', true, `V1 service pincodes are its own list; a paused admin area has no input (see vendor orders.ts offerBlock: pincode check only). Offers visible: ${(off.json?.offers ?? []).length}`, { info: true });
  }
  const slots = await http(SHOP_URL, 'GET', '/api/shop/slots');
  const cfg = await http(SHOP_URL, 'GET', '/api/shop/config');
  check(M, '6.10', 'A serviceability / area route exists on the shop (config, slots, delivery) that reads admin_serviceAreas', false, `no route reads admin_serviceAreas (grep); /api/shop/slots ${slots.status}, /api/shop/config ${cfg.status}`, { gap: true });
  const roleOps = await ctx.staff.operations.rpc('setAcceptingOrders', area, true, 'ops opens', 'x');
  check(M, '6.11', 'Operations role may toggle accepting orders (service.configure)', roleOps.ok, roleOps.error ?? '');
  const roleSup = await ctx.staff.support.rpc('setAcceptingOrders', area, true, 'support opens', 'x');
  check(M, '6.12', 'Support role may not (403)', roleSup.status === 403, `${roleSup.status}`);
}
