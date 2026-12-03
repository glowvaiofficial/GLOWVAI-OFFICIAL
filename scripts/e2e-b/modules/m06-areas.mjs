// Module 6: Service Areas. Admin area changes versus serviceability, order placement and vendor matching.
import { check, fs as db, get, http, SHOP_URL, sleep } from '../lib.mjs';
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

  // The shop: order placement and the serviceability route read the admin areas.
  await sleep(600);
  const cust = await makeCustomer('+919812340077');
  const order = await placeOrder(cust, [{ productId: 'p-serum', quantity: 1 }], '560077');
  check(M, '6.07', 'Shop refuses an order to a PAUSED admin area (560077)', order.status === 409 && order.json?.code === 'NOT_SERVICEABLE', `order status ${order.status} ${order.json?.code ?? ''} ${order.json?.error ?? ''}`);
  const unknown = await placeOrder(await makeCustomer('+919812340078'), [{ productId: 'p-serum', quantity: 1 }], '999999');
  check(M, '6.08', 'Shop refuses an order to a pincode no admin area covers (999999) with a clear message', unknown.status === 409 && /do not deliver/.test(unknown.json?.error ?? ''), `order status ${unknown.status} ${unknown.json?.error ?? ''}`);
  const sPaused = await http(SHOP_URL, 'GET', '/api/shop/serviceability?pincode=560077');
  const sUnknown = await http(SHOP_URL, 'GET', '/api/shop/serviceability?pincode=999999');
  const sBad = await http(SHOP_URL, 'GET', '/api/shop/serviceability?pincode=12');
  check(M, '6.10', 'GET /api/shop/serviceability reads admin_serviceAreas (paused, not covered, bad input)', sPaused.json?.serviceable === false && sPaused.json?.reason === 'AREA_PAUSED' && sUnknown.json?.reason === 'NOT_COVERED' && sBad.status === 400, `${JSON.stringify(sPaused.json)} ${JSON.stringify(sUnknown.json)} ${sBad.status}`);
  await sa.rpc('setAcceptingOrders', area, true, 'Reopen', 'x');
  await sleep(600);
  const reopened = await placeOrder(cust, [{ productId: 'p-serum', quantity: 1 }], '560077');
  const sOpen = await http(SHOP_URL, 'GET', '/api/shop/serviceability?pincode=560077');
  check(M, '6.07b', 'After the admin reopens the area the shop takes the order again', reopened.status === 200 && sOpen.json?.serviceable === true, `order status ${reopened.status}; route ${JSON.stringify(sOpen.json)}`);
  check(M, '6.09', 'Vendor offers honour admin areas (unit-tested: __tests__/e2e-b/gaps2.test.ts, offerBlock AREA)', true, 'A store assigned to an admin area sees only orders whose pincode is in an open area (offerBlock AREA); not assigned: pincode rule only.', { info: true });
  const roleOps = await ctx.staff.operations.rpc('setAcceptingOrders', area, true, 'ops opens', 'x');
  check(M, '6.11', 'Operations role may toggle accepting orders (service.configure)', roleOps.ok, roleOps.error ?? '');
  const roleSup = await ctx.staff.support.rpc('setAcceptingOrders', area, true, 'support opens', 'x');
  check(M, '6.12', 'Support role may not (403)', roleSup.status === 403, `${roleSup.status}`);
  // Leave no areas behind: later modules place orders to 560001, and with areas configured an uncovered pincode is refused.
  for (const d of (await db.collection('admin_serviceAreas').get()).docs) await d.ref.delete();
  await sleep(600);
  const noAreas = await placeOrder(await makeCustomer('+919812340079'), [{ productId: 'p-serum', quantity: 1 }], '999999');
  check(M, '6.13', 'With no area configured the shop behaves as before (any pincode accepted)', noAreas.status === 200, `order status ${noAreas.status}`);
}
