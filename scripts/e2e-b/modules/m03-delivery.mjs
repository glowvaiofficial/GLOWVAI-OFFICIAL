// Module 3: delivery partners. Admin creates a partner, assigns an order, the rider API/page sees it. Needs m02 first
// (uses its approved vendors and customer): run with --only m02,m03.
import { check, fs as db, get, http, SHOP_URL, vendorApi, shopApi, sleep } from '../lib.mjs';
import { placeOrder, makeCustomer } from '../seed.mjs';

const M = 'M3 Delivery';

// The rider routes demand a same-origin POST with JSON.
async function rider(method, url, body, cookie) {
  return http(SHOP_URL, method, `/api/rider${url}`, { body, cookie, headers: { origin: `http://localhost:${new URL(SHOP_URL).port}`, 'sec-fetch-site': 'same-origin' } });
}
const cookieOf = (r) => (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');

export async function run(ctx) {
  if (!ctx.ordV) { check(M, '3.00', 'needs m02 (run --only m02,m03)', false, 'no vendors in context'); return; }
  const sa = ctx.staff.super_admin;
  const { V1 } = ctx.ordV;
  // A fresh customer: the shop allows 3 orders per customer in 10 minutes (orders-post-burst).
  const customer = await makeCustomer('+919812345679');

  // ---- Create the partner ----
  const created = await sa.rpc('createPartner', { name: 'Ravi Kumar', phone: '9876500001', vehicle: 'BIKE', active: true, pin: '482913' }, 'x');
  const pid = created.result?.id;
  check(M, '3.01', 'Admin createPartner (name, phone, vehicle, 6-digit PIN)', created.ok && /^MP-\d+$/.test(pid ?? ''), created.error ?? pid);
  const pdoc = await get(`deliveryPartners/${pid}`);
  check(M, '3.02', 'Shop deliveryPartners/{id} holds phoneHash and pinHash (no plain phone or PIN)', !!pdoc?.phoneHash && !!pdoc?.pinHash && !JSON.stringify(pdoc).includes('9876500001') && !JSON.stringify(pdoc).includes('482913'), Object.keys(pdoc ?? {}).join(','));
  const weak = await sa.rpc('createPartner', { name: 'Weak Pin', phone: '9876500002', vehicle: 'BIKE', active: true, pin: '123456' }, 'x');
  check(M, '3.03', 'Weak PIN refused', !weak.ok, weak.error);
  const lp = await sa.rpc('listPartners');
  check(M, '3.04', 'Admin partner list masks the phone', lp.ok && (lp.result ?? []).some((p) => p.id === pid && /•/.test(p.phoneMasked ?? p.phone ?? '')), JSON.stringify((lp.result ?? [])[0] ?? {}).slice(0, 160));

  // ---- Rider sign-in (RIDER_SESSION_SECRET is set by the harness) ----
  const bad = await rider('POST', '/signin', { phone: '9876500001', pin: '000111' });
  check(M, '3.05', 'Wrong PIN refused (401/400, generic message)', bad.status >= 400 && bad.status < 500, `${bad.status} ${bad.json?.error ?? bad.text.slice(0, 80)}`);
  const good = await rider('POST', '/signin', { phone: '9876500001', pin: '482913' });
  const cookie = cookieOf(good);
  check(M, '3.06', 'Rider signs in with the admin-created phone + PIN (gv_rider cookie)', good.status === 200 && /gv_rider=/.test(cookie), `${good.status} ${good.json?.error ?? ''}`);
  const me = await rider('GET', '/me', undefined, cookie);
  check(M, '3.07', 'GET /api/rider/me returns the partner first name', me.status === 200 && me.json?.partner?.firstName === 'Ravi', JSON.stringify(me.json));

  // ---- A fresh order, accepted, packed and made ready by the vendor ----
  const customerLoc = { lat: 12.9716, lng: 77.5946 };
  const p4 = await placeOrder(customer, [{ productId: 'p-cream', quantity: 1 }], '560001', { customerLocation: customerLoc });
  const o4 = p4.json?.orderId;
  await vendorApi('POST', '/status', V1.idToken, { isOnline: true });
  const acc = await vendorApi('POST', `/orders/${o4}/accept`, V1.idToken, {});
  const pack = await vendorApi('POST', `/orders/${o4}/packed`, V1.idToken, { checkedProductIds: ['p-cream'] });
  const rdy = await vendorApi('POST', `/orders/${o4}/ready`, V1.idToken, {});
  check(M, '3.08', 'Order accepted, packed and made ready by the vendor', acc.status === 200 && pack.status === 200 && rdy.status === 200, `${acc.status}/${pack.status}/${rdy.status}`);
  const empty = await rider('GET', '/deliveries', undefined, cookie);
  check(M, '3.09', 'Rider sees no delivery before an assignment', empty.status === 200 && (empty.json?.deliveries ?? []).length === 0, JSON.stringify(empty.json).slice(0, 120));
  await sa.rpc('addOrderNote', o4, 'sync', 'x');

  // ---- Assign ----
  const asg = await sa.rpc('assignPartner', o4, pid, 'x');
  check(M, '3.10', 'Admin assignPartner to a READY_FOR_PICKUP order', asg.ok, asg.error ?? '');
  const d4 = await get(`orders/${o4}`);
  check(M, '3.11', 'Shop order carries deliveryPartnerId and name', d4?.deliveryPartnerId === pid && d4?.deliveryPartnerName === 'Ravi Kumar', JSON.stringify({ id: d4?.deliveryPartnerId, n: d4?.deliveryPartnerName }));
  const list = await rider('GET', '/deliveries', undefined, cookie);
  const row = (list.json?.deliveries ?? []).find((d) => d.orderId === o4);
  check(M, '3.12', 'Rider /api/rider/deliveries lists the assignment', !!row, JSON.stringify(list.json).slice(0, 200));
  const leak = JSON.stringify(row ?? {});
  check(M, '3.13', 'Rider-safe row: no customer name, phone or full address', !/Test Customer|9812345678|MG Road|Near park/.test(leak), leak.slice(0, 160));
  const ao = ((await sa.rpc('listOrders')).result ?? []).find((o) => o.id === o4);
  check(M, '3.14', 'Admin Orders row shows the partner', ao?.deliveryPartnerId === pid, JSON.stringify({ id: ao?.deliveryPartnerId, name: ao?.deliveryPartnerName, riderId: ao?.riderId }));
  const dupe = await sa.rpc('assignPartner', o4, 'MP-999', 'x');
  check(M, '3.15', 'Unknown partner refused', !dupe.ok, dupe.error);

  // ---- Admin out-for-delivery versus rider start ----
  const ofd = await sa.rpc('markOutForDelivery', o4, 'x');
  const dAfterOfd = await get(`orders/${o4}`);
  check(M, '3.16', 'Admin markOutForDelivery (needs PICKED_UP first) moves the shop status', dAfterOfd?.status === 'OUT_FOR_DELIVERY', `ok=${ofd.ok} ${ofd.error ?? ''}; shop status ${dAfterOfd?.status}`, { gap: true });
  const start = await rider('POST', `/deliveries/${o4}/start`, {}, cookie);
  const dStart = await get(`orders/${o4}`);
  check(M, '3.17', 'Rider start: READY_FOR_PICKUP -> OUT_FOR_DELIVERY on the shop order', start.status === 200 && dStart?.status === 'OUT_FOR_DELIVERY', `${start.status} ${start.json?.error ?? ''}; shop ${dStart?.status}`);
  await sa.rpc('addOrderNote', o4, 'sync', 'x');
  const aoOut = ((await sa.rpc('listOrders')).result ?? []).find((o) => o.id === o4);
  check(M, '3.18', 'Admin sees OUT_FOR_DELIVERY after the rider starts', aoOut?.fulfilment === 'OUT_FOR_DELIVERY', aoOut?.fulfilment);
  const cust = await shopApi('GET', '/orders', customer.idToken);
  check(M, '3.19', 'Customer sees OUT_FOR_DELIVERY', (cust.json?.orders ?? []).find((o) => o.orderId === o4)?.status === 'OUT_FOR_DELIVERY', '');
  const vv = await vendorApi('GET', '/orders?since=0', V1.idToken);
  const vo = (vv.json?.orders ?? []).find((o) => o.orderId === o4);
  check(M, '3.20', 'Vendor timeline shows HANDED_TO_RIDER', (vo?.timeline ?? []).some((t) => /hand/i.test(t.label ?? t.stage ?? '')), JSON.stringify(vo?.timeline));

  // ---- Arrival, delivery code, completion ----
  const loc = await rider('POST', '/location', { lat: customerLoc.lat, lng: customerLoc.lng, accuracy: 10 }, cookie);
  const codeBefore = await shopApi('GET', `/orders/${o4}/delivery-code`, customer.idToken);
  check(M, '3.20a', 'Before the rider marks arrival the customer cannot see the delivery code', codeBefore.json?.deliveryCode?.available === false, JSON.stringify(codeBefore.json?.deliveryCode));
  const arr = await rider('POST', `/deliveries/${o4}/arrived`, {}, cookie);
  const arrDoc = await get(`orders/${o4}`);
  check(M, '3.20c', 'Rider "I have arrived" sets orders.riderArrivedAt', arr.status === 200 && !!arrDoc?.riderArrivedAt, `${arr.status} ${arrDoc?.riderArrivedAt}`);
  const arr2 = await rider('POST', `/deliveries/${o4}/arrived`, {}, cookie);
  check(M, '3.20d', 'A repeat is harmless (arrival time unchanged)', arr2.status === 200 && (await get(`orders/${o4}`))?.riderArrivedAt === arrDoc?.riderArrivedAt, `${arr2.status}`);
  const code = await shopApi('GET', `/orders/${o4}/delivery-code`, customer.idToken);
  check(M, '3.20b', 'After the rider marks arrival the customer can see the delivery code (stage 8)', code.json?.deliveryCode?.available === true, `code response ${code.json?.deliveryCode?.available}`);
  const digits = code.json?.deliveryCode?.code;
  if (/^\d{4}$/.test(digits ?? '')) {
    const wrong = await rider('POST', `/deliveries/${o4}/code`, { code: digits === '0000' ? '1111' : '0000' }, cookie);
    check(M, '3.21', 'Wrong delivery code refused', wrong.status === 400, `${wrong.status} ${wrong.json?.code ?? ''}`);
    const done = await rider('POST', `/deliveries/${o4}/code`, { code: digits }, cookie);
    const dDone = await get(`orders/${o4}`);
    check(M, '3.22', 'Customer code completes the delivery (DELIVERED + deliveredAt)', done.status === 200 && dDone?.status === 'DELIVERED' && !!dDone?.deliveredAt, `${done.status} shop ${dDone?.status}`);
    await sa.rpc('addOrderNote', o4, 'sync', 'x');
    const aoDone = ((await sa.rpc('listOrders')).result ?? []).find((o) => o.id === o4);
    check(M, '3.23', 'Admin sees DELIVERED', aoDone?.fulfilment === 'DELIVERED', aoDone?.fulfilment);
  } else {
    check(M, '3.21', 'Delivery code reachable by the customer once the rider is at the drop point', false, `location ${loc.status}; code response ${JSON.stringify(code.json)}`, { skip: true });
  }

  // ---- Deactivate the partner ----
  const off = await sa.rpc('updatePartner', pid, { name: 'Ravi Kumar', phone: '', vehicle: 'BIKE', active: false }, 'x');
  check(M, '3.24', 'Admin deactivates the partner', off.ok, off.error ?? '');
  const meOff = await rider('GET', '/me', undefined, cookie);
  check(M, '3.25', 'Deactivated partner loses rider access immediately', meOff.status === 401 || meOff.status === 403, `${meOff.status}`);
  const signOff = await rider('POST', '/signin', { phone: '9876500001', pin: '482913' });
  check(M, '3.26', 'Deactivated partner cannot sign in again', signOff.status >= 400, `${signOff.status}`);
  const p5 = await placeOrder(customer, [{ productId: 'p-cream', quantity: 1 }]);
  const o5 = p5.json?.orderId;
  await vendorApi('POST', `/orders/${o5}/accept`, V1.idToken, {});
  await vendorApi('POST', `/orders/${o5}/packed`, V1.idToken, { checkedProductIds: ['p-cream'] });
  await sa.rpc('addOrderNote', o5, 'sync', 'x');
  const asgOff = await sa.rpc('assignPartner', o5, pid, 'x');
  check(M, '3.27', 'Assigning an inactive partner is refused', !asgOff.ok, asgOff.error ?? '');
  await sleep(100);
}
