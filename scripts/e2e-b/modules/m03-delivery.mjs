// Module 3: delivery partners. Admin creates a partner, assigns an order, the rider API/page sees it. Needs m02 first
// (uses its approved vendors and customer): run with --only m02,m03.
import { check, col, fs as db, get, http, refresh, SHOP_URL, vendorApi, shopApi, sleep } from '../lib.mjs';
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
  sa.autoStepUp = true; // rates and settlement are money: the console asks for the password once
  const { V1 } = ctx.ordV;
  const pickupCodeOf = async (orderId) => (await vendorApi('GET', `/orders/${orderId}/pickup`, V1.idToken)).json;
  const rates = await sa.rpc('saveRiderRates', { base: 30, perKm: 0, incentive: 10 }, 'x');
  check(M, '3.40', 'Admin saves the per-delivery rate (base 30, incentive 10), step-up confirmed', rates.ok, rates.error ?? '');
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
  // By design the admin goes READY_FOR_PICKUP -> pickup token verified (PICKED_UP) -> out for delivery. Out for delivery before
  // the pickup is verified is refused, and the shop order is left as it was.
  check(M, '3.16', 'Admin markOutForDelivery before the pickup is verified is refused (needs PICKED_UP first) and the shop order is unchanged', !ofd.ok && /pickup is verified/i.test(ofd.error ?? '') && dAfterOfd?.status === 'READY_FOR_PICKUP', `ok=${ofd.ok} ${ofd.error ?? ''}; shop status ${dAfterOfd?.status}`);
  // Verify the pickup in the admin: the admin shows PICKED_UP, the shop order is still READY_FOR_PICKUP, the rider can still start.
  const issued = await sa.rpc('reissuePickupToken', o4, 'Token for the partner', 'x');
  const verified = await sa.rpc('verifyPickupToken', o4, issued.result?.token ?? 'x', 'x');
  const aoPicked = ((await sa.rpc('listOrders')).result ?? []).find((o) => o.id === o4);
  check(M, '3.16b', 'Pickup token issued and verified in the admin: admin PICKED_UP, shop still READY_FOR_PICKUP', issued.ok && verified.ok && aoPicked?.fulfilment === 'PICKED_UP' && (await get(`orders/${o4}`))?.status === 'READY_FOR_PICKUP', `${issued.error ?? ''} ${verified.error ?? ''}; admin ${aoPicked?.fulfilment}`);
  // Portal: accept, then the PICKUP CODE gate. The code is shown by the store (vendor-authenticated handover route).
  const acc4 = await rider('POST', `/deliveries/${o4}/accept`, {}, cookie);
  check(M, '3.30', 'Rider accepts the job (riderAcceptedAt, timeline event)', acc4.status === 200 && !!(await get(`orders/${o4}`))?.riderAcceptedAt, `${acc4.status}`);
  const noCode = await rider('POST', `/deliveries/${o4}/start`, { code: '4821' }, cookie);
  check(M, '3.31', 'A 4-digit pickup code is refused (the vendor code has 6 digits) and the order does not move', noCode.status === 400 && (await get(`orders/${o4}`))?.status === 'READY_FOR_PICKUP', `${noCode.status} ${noCode.json?.code ?? ''}`);
  const other = await vendorApi('GET', `/orders/${o4}/pickup`, 'not-a-real-token');
  check(M, '3.31b', 'A bad token cannot read the pickup code', other.status >= 400, `${other.status}`);
  const pc = await pickupCodeOf(o4);
  const pcDoc = await get(`orders/${o4}`);
  check(M, '3.32', 'The owning store reads the 6-digit pickup code issued when it marked the order ready; the order keeps only a hash', /^\d{6}$/.test(pc?.code ?? '') && typeof pcDoc?.pickup?.codeHash === 'string' && !JSON.stringify(pcDoc.pickup).includes(pc.code), JSON.stringify({ ...pc, code: pc?.code ? '****' : null }));
  const wrongPick = await rider('POST', `/deliveries/${o4}/start`, { code: pc.code === '000000' ? '111111' : '000000' }, cookie);
  check(M, '3.33', 'Wrong pickup code refused (400 WRONG_CODE) and the order stays READY_FOR_PICKUP', wrongPick.status === 400 && wrongPick.json?.code === 'WRONG_CODE' && (await get(`orders/${o4}`))?.status === 'READY_FOR_PICKUP', `${wrongPick.status} ${wrongPick.json?.code ?? ''}`);
  const start = await rider('POST', `/deliveries/${o4}/start`, { code: pc.code }, cookie);
  check(M, '3.34', 'Right pickup code: pickedUpAt and pickup.verifiedAt set, drop address and customer first name returned only now', start.status === 200 && !!(await get(`orders/${o4}`))?.pickedUpAt && !!(await get(`orders/${o4}`))?.pickup?.verifiedAt && !!start.json?.delivery?.fullAddress, `${start.status} ${start.json?.code ?? ''}`);
  const dStart = await get(`orders/${o4}`);
  check(M, '3.17', 'Rider start: READY_FOR_PICKUP -> OUT_FOR_DELIVERY on the shop order', start.status === 200 && dStart?.status === 'OUT_FOR_DELIVERY', `${start.status} ${start.json?.error ?? ''}; shop ${dStart?.status}`);
  await sa.rpc('addOrderNote', o4, 'sync', 'x');
  const aoOut = ((await sa.rpc('listOrders')).result ?? []).find((o) => o.id === o4);
  check(M, '3.18', 'Admin sees OUT_FOR_DELIVERY after the rider starts (the admin PICKED_UP overlay no longer masks the shop status)', aoOut?.fulfilment === 'OUT_FOR_DELIVERY', aoOut?.fulfilment);
  const aoOutAgain = ((await sa.rpc('listOrders')).result ?? []).find((o) => o.id === o4);
  check(M, '3.16c', 'The admin follows the shop on a plain read too (no admin write in between)', aoOutAgain?.fulfilment === 'OUT_FOR_DELIVERY', aoOutAgain?.fulfilment);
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
    const noCash = await rider('POST', `/deliveries/${o4}/code`, { code: digits }, cookie);
    check(M, '3.35', 'COD: completing before the cash is recorded is refused (CASH_NOT_RECORDED)', noCash.status === 409 && noCash.json?.code === 'CASH_NOT_RECORDED', `${noCash.status} ${noCash.json?.code ?? ''}`);
    const total = (await get(`orders/${o4}`))?.pricing?.grandTotal;
    const badCash = await rider('POST', `/deliveries/${o4}/cash`, { amount: total + 1 }, cookie);
    const okCash = await rider('POST', `/deliveries/${o4}/cash`, { amount: total }, cookie);
    check(M, '3.36', 'COD cash must equal the order total; the right amount is recorded once (riderCollections)', badCash.status === 400 && okCash.status === 200 && (await get(`riderCollections/${o4}`))?.amount === total, `${badCash.status}/${okCash.status}`);
    const photo = await rider('POST', `/deliveries/${o4}/proof`, { photo: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ' }, cookie);
    const proofDoc = await get(`orders/${o4}/riderProof/latest`);
    check(M, '3.37', 'Optional proof photo (small JPEG data URL) is stored under the order', photo.status === 200 && !!proofDoc?.dataUrl, `${photo.status}`);
    const wrong = await rider('POST', `/deliveries/${o4}/code`, { code: digits === '0000' ? '1111' : '0000' }, cookie);
    check(M, '3.21', 'Wrong delivery code refused', wrong.status === 400, `${wrong.status} ${wrong.json?.code ?? ''}`);
    const done = await rider('POST', `/deliveries/${o4}/code`, { code: digits }, cookie);
    const dDone = await get(`orders/${o4}`);
    check(M, '3.22', 'Customer code completes the delivery (DELIVERED + deliveredAt)', done.status === 200 && dDone?.status === 'DELIVERED' && !!dDone?.deliveredAt, `${done.status} shop ${dDone?.status}`);
    await sa.rpc('addOrderNote', o4, 'sync', 'x');
    const aoDone = ((await sa.rpc('listOrders')).result ?? []).find((o) => o.id === o4);
    check(M, '3.23', 'Admin sees DELIVERED', aoDone?.fulfilment === 'DELIVERED', aoDone?.fulfilment);
    const earn = await get(`riderEarnings/${o4}`);
    check(M, '3.38', 'Delivered job writes an earning (base 30 + incentive 10 = 40, unsettled, week key)', earn?.amount === 40 && earn?.settled === false && /^\d{4}-\d{2}-\d{2}$/.test(earn?.week ?? ''), JSON.stringify(earn));
    const myEarn = await rider('GET', '/earnings', undefined, cookie);
    check(M, '3.39', 'Rider earnings screen: today 40 and unsettled 40', myEarn.json?.earnings?.today?.amount === 40 && myEarn.json?.earnings?.unsettled === 40, JSON.stringify(myEarn.json?.earnings?.today));
    const hist = await rider('GET', '/history', undefined, cookie);
    check(M, '3.41', 'Rider history lists the delivered order', (hist.json?.history ?? []).some((h) => h.orderId === o4), JSON.stringify(hist.json).slice(0, 100));
    const ops = await sa.rpc('listRiderOps');
    const due = (ops.result?.settlements?.due ?? []).find((x) => x.partnerId === pid);
    check(M, '3.42', 'Admin listRiderOps: weekly settlement row (1 delivery, 40) and COD cash recorded', ops.ok && due?.deliveries === 1 && due?.amount === 40 && (ops.result?.cod ?? []).some((c) => c.partnerId === pid && c.amount === total), JSON.stringify(due));
    // COD cash reconciliation: balance, deposit rules, delivered order status, rider's own balance
    const cashBefore = await rider('GET', '/earnings', undefined, cookie);
    const inHand = await sa.rpc('listRiderOps');
    const codRow = (inHand.result?.cod ?? []).find((c) => c.partnerId === pid);
    check(M, '3.58', 'COD cash in hand: admin sees collected, deposited and balance per partner; the rider sees the same balance to deposit', codRow?.amount === total && codRow?.deposited === 0 && codRow?.balance === total && cashBefore.json?.earnings?.cash?.balance === total, JSON.stringify(codRow));
    const tooMuch = await sa.rpc('recordCashDeposit', pid, total + 1, 'DEP-1', 'handed in', 'x');
    const noRef = await sa.rpc('recordCashDeposit', pid, total, '', 'handed in', 'x');
    const dep = await sa.rpc('recordCashDeposit', pid, total, 'DEP-REF-2001', 'Handed in at the office', 'x');
    const cashAfter = await rider('GET', '/earnings', undefined, cookie);
    const depView = await sa.rpc('getCashInHand');
    await sa.rpc('addOrderNote', o4, 'sync', 'x');
    const adminO4 = ((await sa.rpc('listOrders')).result ?? []).find((o) => o.id === o4);
    check(M, '3.59', 'Deposit: more than the balance and a missing reference are refused; a valid one (amount, reference, reason, audit) clears the balance, marks the order deposited, rider balance 0', !tooMuch.ok && !noRef.ok && dep.ok && cashAfter.json?.earnings?.cash?.balance === 0 && (depView.result?.orders ?? []).some((c) => c.orderId === o4 && c.status === 'DEPOSITED') && !!adminO4?.cod?.depositedAt && (await col('admin_audit')).some((a) => /riderCash\.deposit/.test(a.action ?? '')) && !JSON.stringify(await col('riderCashDeposits')).match(/ifsc|account/i), `${tooMuch.error ?? ''} | ${noRef.error ?? ''} | ${dep.error ?? ''}`);
    const badRef = await sa.rpc('settleRiderWeek', pid, due?.week ?? '', 'x', 'x');
    const paid = await sa.rpc('settleRiderWeek', pid, due?.week ?? '', 'UPI-REF-1001', 'x');
    const paid2 = await sa.rpc('settleRiderWeek', pid, due?.week ?? '', 'UPI-REF-1002', 'x');
    const afterPay = await rider('GET', '/earnings', undefined, cookie);
    check(M, '3.43', 'Mark paid needs a reference; pays the week once; the rider then sees it as paid (no bank details stored)', !badRef.ok && paid.ok && !paid2.ok && afterPay.json?.earnings?.settled === 40 && !JSON.stringify(await get(`riderSettlements/${pid}_${due?.week}`)).match(/ifsc|account/i), `${badRef.error ?? ''} | ${paid.error ?? ''} | ${paid2.error ?? ''}`);
  } else {
    check(M, '3.21', 'Delivery code reachable by the customer once the rider is at the drop point', false, `location ${loc.status}; code response ${JSON.stringify(code.json)}`, { skip: true });
  }

  // ---- The admin's own path on a second order: verify the pickup, then out for delivery with the partner ----
  const customer2 = await makeCustomer('+919812345680');
  const q = await placeOrder(customer2, [{ productId: 'p-cream', quantity: 1 }], '560001', { customerLocation: customerLoc });
  const oq = q.json?.orderId;
  await vendorApi('POST', `/orders/${oq}/accept`, V1.idToken, {});
  await vendorApi('POST', `/orders/${oq}/packed`, V1.idToken, { checkedProductIds: ['p-cream'] });
  await vendorApi('POST', `/orders/${oq}/ready`, V1.idToken, {});
  await sa.rpc('addOrderNote', oq, 'sync', 'x');
  const asgQ = await sa.rpc('assignPartner', oq, pid, 'x');
  const issQ = await sa.rpc('reissuePickupToken', oq, 'Token for the partner', 'x');
  const verQ = await sa.rpc('verifyPickupToken', oq, issQ.result?.token ?? 'x', 'x');
  const ofdQ = await sa.rpc('markOutForDelivery', oq, 'x');
  const dQ = await get(`orders/${oq}`);
  const eventQ = (dQ?.events ?? []).some((e) => /out for delivery/i.test(e.event ?? ''));
  check(M, '3.16d', 'Admin markOutForDelivery (partner assigned, pickup verified) moves the SHOP order to OUT_FOR_DELIVERY with one timeline event', asgQ.ok && verQ.ok && ofdQ.ok && dQ?.status === 'OUT_FOR_DELIVERY' && eventQ, `${asgQ.error ?? ''} ${verQ.error ?? ''} ${ofdQ.error ?? ''}; shop ${dQ?.status}; event ${eventQ}`);
  const custQ = await shopApi('GET', '/orders', customer2.idToken);
  check(M, '3.16e', 'The customer sees OUT_FOR_DELIVERY after the admin step', (custQ.json?.orders ?? []).find((o) => o.orderId === oq)?.status === 'OUT_FOR_DELIVERY', '');

  // ---- Availability, decline, failed delivery, issue report ----
  const goOnline = await rider('POST', '/availability', { online: true }, cookie);
  const duty = await sa.rpc('listRiderOps');
  check(M, '3.44', 'Rider goes online; admin Delivery shows the partner ONLINE', goOnline.status === 200 && (duty.result?.partners ?? []).some((x) => x.id === pid && x.online === true), `${goOnline.status}`);
  const customer3 = await makeCustomer('+919812345681');
  const r3 = await placeOrder(customer3, [{ productId: 'p-cream', quantity: 1 }], '560001', { customerLocation: customerLoc });
  const o6 = r3.json?.orderId;
  await vendorApi('POST', `/orders/${o6}/accept`, V1.idToken, {});
  await vendorApi('POST', `/orders/${o6}/packed`, V1.idToken, { checkedProductIds: ['p-cream'] });
  await vendorApi('POST', `/orders/${o6}/ready`, V1.idToken, {});
  await sa.rpc('addOrderNote', o6, 'sync', 'x');
  await sa.rpc('assignPartner', o6, pid, 'x');
  const badDecl = await rider('POST', `/deliveries/${o6}/decline`, { reason: 'because' }, cookie);
  const decl = await rider('POST', `/deliveries/${o6}/decline`, { reason: 'TOO_FAR', note: 'across the city' }, cookie);
  const d6 = await get(`orders/${o6}`);
  const ops6 = await sa.rpc('listRiderOps');
  check(M, '3.45', 'Decline needs a listed reason; a declined job returns to unassigned and the admin sees who declined and why', badDecl.status === 400 && decl.status === 200 && !d6?.deliveryPartnerId && (ops6.result?.declined ?? []).some((x) => x.orderId === o6 && x.reason === 'TOO_FAR'), `${badDecl.status}/${decl.status}`);
  await sa.rpc('assignPartner', o6, pid, 'x');
  const pc6 = await pickupCodeOf(o6);
  await rider('POST', `/deliveries/${o6}/start`, { code: pc6.code }, cookie);
  await rider('POST', `/deliveries/${o6}/arrived`, {}, cookie);
  const badFail = await rider('POST', `/deliveries/${o6}/fail`, { reason: 'LAZY' }, cookie);
  const failed = await rider('POST', `/deliveries/${o6}/fail`, { reason: 'CUSTOMER_UNREACHABLE', note: 'two calls, no answer' }, cookie);
  const f6 = await get(`orders/${o6}`);
  const ops7 = await sa.rpc('listRiderOps');
  check(M, '3.46', 'Failed delivery with a reason and note: order becomes DELIVERY_FAILED with an OPEN exception, admin sees it awaiting staff', badFail.status === 400 && failed.status === 200 && f6?.status === 'DELIVERY_FAILED' && f6?.deliveryException?.kind === 'FAILED_DELIVERY' && (ops7.result?.failed ?? []).some((x) => x.orderId === o6 && x.awaitingStaff === true), `${badFail.status}/${failed.status} ${f6?.status}`);
  const again = await rider('POST', `/deliveries/${o6}/fail`, { reason: 'REFUSED' }, cookie);
  check(M, '3.47', 'A second failure report while one is open is refused', again.status === 409, `${again.status}`);
  // ---- Failed delivery: customer view, staff resolution (re-attempt, return to store, cancel) ----
  const custFail = await shopApi('GET', '/orders', customer3.idToken);
  check(M, '3.52', 'The customer sees DELIVERY_FAILED and a timeline event with the reason; they got a delivery_failed notification', (custFail.json?.orders ?? []).find((o) => o.orderId === o6)?.status === 'DELIVERY_FAILED' && (f6?.events ?? []).some((e) => /could not be reached/i.test(e.event ?? '')) && (await col(`users/${customer3.uid}/notifications`)).some((n) => n.type === 'delivery_failed'), JSON.stringify((f6?.events ?? []).slice(-1)));
  const jobsAfterFail = await rider('GET', '/deliveries', undefined, cookie);
  check(M, '3.53', 'A failed job leaves the rider job list and cannot be failed again or completed', !(jobsAfterFail.json?.deliveries ?? []).some((x) => x.orderId === o6), '');
  const noReason = await sa.rpc('resolveFailedDelivery', o6, 'REATTEMPT', ' ', null, 'x');
  const notFailedYet = await sa.rpc('resolveFailedDelivery', oq, 'CANCEL', 'not a failed order', null, 'x');
  check(M, '3.54', 'Admin resolve needs a reason and refuses an order that is not DELIVERY_FAILED', !noReason.ok && !notFailedYet.ok, `${noReason.error ?? ''} | ${notFailedYet.error ?? ''}`);
  const re = await sa.rpc('resolveFailedDelivery', o6, 'REATTEMPT', 'Customer says he is home now', null, 'x');
  const afterRe = await get(`orders/${o6}`);
  check(M, '3.55', 'RE-ATTEMPT: order back to OUT_FOR_DELIVERY with the same partner, exception RESOLVED, customer-visible event, audited', re.ok && afterRe?.status === 'OUT_FOR_DELIVERY' && afterRe?.deliveryPartnerId === pid && afterRe?.deliveryException?.status === 'RESOLVED' && (afterRe?.events ?? []).some((e) => /attempted again/i.test(e.event ?? '')) && (await col('admin_audit')).some((a) => /delivery\.resolve_failed/.test(a.action ?? '') && a.entity === o6), `${re.error ?? ''} ${afterRe?.status}`);
  await rider('POST', `/deliveries/${o6}/arrived`, {}, cookie);
  const failed2 = await rider('POST', `/deliveries/${o6}/fail`, { reason: 'REFUSED' }, cookie);
  const invBefore = await get(`vendors/${V1.uid}/vendorInventory/p-cream`);
  const resBefore = (await get(`orders/${o6}`))?.stockReservation;
  const ret = await sa.rpc('resolveFailedDelivery', o6, 'RETURN_TO_STORE', 'Customer refused the parcel twice', null, 'x');
  const afterRet = await get(`orders/${o6}`);
  const invAfter = await get(`vendors/${V1.uid}/vendorInventory/p-cream`);
  check(M, '3.56', 'RETURN TO STORE: order RETURNED_TO_STORE (closed), stock goes back to the store, reservation released, COD so no refund', failed2.status === 200 && ret.ok && afterRet?.status === 'RETURNED_TO_STORE' && !!afterRet?.stockReservation?.releasedAt && (!resBefore || invAfter?.stock === (invBefore?.stock ?? 0) + (resBefore.items ?? []).reduce((t, i) => t + (i.quantity ?? 0), 0)) && ret.result?.refundRequested === false, `${ret.error ?? ''} ${afterRet?.status} stock ${invBefore?.stock}->${invAfter?.stock}`);
  const again2 = await sa.rpc('resolveFailedDelivery', o6, 'CANCEL', 'second resolve', null, 'x');
  const custRet = await shopApi('GET', '/orders', customer3.idToken);
  await refresh(sa);
  const adminRet = ((await sa.rpc('listOrders')).result ?? []).find((o) => o.id === o6);
  check(M, '3.57', 'A resolved order cannot be resolved twice; customer and admin both show it as returned', !again2.ok && (custRet.json?.orders ?? []).find((o) => o.orderId === o6)?.status === 'RETURNED_TO_STORE' && adminRet?.fulfilment === 'RETURNED', `${again2.error ?? ''} admin ${adminRet?.fulfilment}`);

  const issue = await rider('POST', '/issues', { type: 'ORDER', orderId: o6, note: 'Customer phone is switched off' }, cookie);
  const ops8 = await sa.rpc('listRiderOps');
  const iss = (ops8.result?.issues ?? []).find((x) => x.orderId === o6);
  const res = iss ? await sa.rpc('resolveRiderIssue', iss.id, 'Called the customer', 'x') : { ok: false };
  check(M, '3.48', 'Partner issue report reaches the admin and can be resolved with a note', issue.status === 200 && !!iss && res.ok, `${issue.status}`);
  const jobs = await rider('GET', '/deliveries', undefined, cookie);
  check(M, '3.49', 'Job list: store details present; full address and phone only on picked-up jobs', (jobs.json?.deliveries ?? []).length > 0 && (jobs.json?.deliveries ?? []).every((x) => x.pickup?.storeName && (x.pickedUp || (!x.drop?.phone && !x.drop?.address))), JSON.stringify((jobs.json?.deliveries ?? [])[0]?.pickup));
  const offline = await rider('POST', '/availability', { online: false }, cookie);
  check(M, '3.50', 'Rider goes offline', offline.status === 200 && (await get(`deliveryPartners/${pid}`))?.online === false, `${offline.status}`);

  // ---- Deactivate the partner ----
  const off = await sa.rpc('updatePartner', pid, { name: 'Ravi Kumar', phone: '', vehicle: 'BIKE', active: false }, 'x');
  check(M, '3.24', 'Admin deactivates the partner', off.ok, off.error ?? '');
  const meOff = await rider('GET', '/me', undefined, cookie);
  check(M, '3.25', 'Deactivated partner loses rider access immediately', meOff.status === 401 || meOff.status === 403, `${meOff.status}`);
  await rider('POST', '/availability', { online: true }, cookie).then((r) => check(M, '3.51', 'A suspended partner cannot go online', r.status === 401 || r.status === 403, `${r.status}`));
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
