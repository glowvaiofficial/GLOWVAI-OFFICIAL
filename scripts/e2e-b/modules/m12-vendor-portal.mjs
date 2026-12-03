// Module 12: vendor portal. KYC documents (upload, admin sees them, request and re-upload), pickup code, vendor give-back,
// offer expiry, inventory batch/expiry, store pause reason, commission, settlements and payout batches reaching the vendor.
import { check, fs, get, sleep, until, vendorApi, refresh } from '../lib.mjs';
import { approvedVendors, makeCustomer, makeVendor, placeOrder, seedProducts } from '../seed.mjs';

const M = 'M12 Vendor portal';
const PNG = 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(2000, 7)]).toString('base64');

export async function run(ctx) {
  const sa = ctx.staff.super_admin;
  sa.autoStepUp = true;
  await seedProducts();

  // ---- Onboarding and KYC documents ----
  const P = await makeVendor(31);
  const adminVendor = async (id) => { await refresh(sa); return ((await sa.rpc('listVendors')).result ?? []).find((v) => v.id === id); };
  check(M, '12.01', 'Application stores PAN last 4, masked bank, address, hours, service pincodes', P.applyStatus === 200 && P.applyBody?.vendor?.application?.panLast4 === '1234F'.slice(1) && P.applyBody?.vendor?.application?.bank?.accLast4 === '1234' && P.applyBody?.vendor?.application?.servicePincodes?.length === 2, JSON.stringify({ pan: P.applyBody?.vendor?.application?.panLast4, ifsc: P.applyBody?.vendor?.application?.bank?.ifscMasked }));
  const appDoc = await get(`vendorApplications/${P.appId}`);
  check(M, '12.02', 'Application document holds no full PAN, no full account number, no full IFSC', appDoc?.pan === undefined && appDoc?.panLast4?.length === 4 && !/HDFC0001234/.test(JSON.stringify(appDoc)) && !('accountNumber' in (appDoc?.bank ?? {})), JSON.stringify(appDoc?.bank));
  let v0 = await adminVendor(P.appId);
  check(M, '12.03', 'Admin Vendors screen derives KYC PENDING from the stored PAN and bank', v0?.kycStatus === 'PENDING', `kyc ${v0?.kycStatus}`);

  const bad1 = await vendorApi('POST', '/documents', P.idToken, { key: 'pan', dataUrl: 'data:text/html;base64,PGI+' });
  const bad2 = await vendorApi('POST', '/documents', P.idToken, { key: 'pan', dataUrl: 'data:image/png;base64,' + Buffer.alloc(400 * 1024, 1).toString('base64') });
  const bad3 = await vendorApi('POST', '/documents', P.idToken, { key: 'pan', dataUrl: 'data:image/png;base64,' + Buffer.from('this is not a png').toString('base64') });
  check(M, '12.04', 'Upload refuses a non-image type, an oversize file and a fake image', bad1.status === 400 && [400, 413].includes(bad2.status) && bad3.status === 400, `${bad1.status}/${bad2.status}/${bad3.status}`);
  const up = await vendorApi('POST', '/documents', P.idToken, { key: 'bank', dataUrl: PNG });
  const up2 = await vendorApi('POST', '/documents', P.idToken, { key: 'pan', dataUrl: PNG });
  check(M, '12.05', 'Vendor uploads Bank proof and PAN card', up.status === 200 && up2.status === 200 && up2.json?.documents?.length === 2, `${up.status} ${up2.status}`);
  const sub = await get(`vendorApplications/${P.appId}/documents/bank`);
  const appAfter = await get(`vendorApplications/${P.appId}`);
  check(M, '12.06', 'File content lives in the documents subcollection, never in the application document', !!sub?.dataUrl && !JSON.stringify(appAfter).includes('base64') && appAfter?.documentsSummary?.length === 2, `summary ${appAfter?.documentsSummary?.length}`);
  v0 = await adminVendor(P.appId);
  const docState = Object.fromEntries((v0?.documents ?? []).map((d) => [d.name, d.status]));
  check(M, '12.07', 'Admin Vendors shows Bank proof and PAN card as PRESENT from the upload', docState['Bank proof'] === 'PRESENT' && docState['PAN card'] === 'PRESENT', JSON.stringify(docState));
  const view = await sa.rpc('getVendorDocument', P.appId, 'bank', 'x');
  check(M, '12.08', 'Admin can open a vendor document (audited, staff only)', view.ok && view.result?.dataUrl?.startsWith('data:image/png'), view.error ?? '');
  const noRole = await ctx.staff.analyst.rpc('getVendorDocument', P.appId, 'bank', 'x');
  check(M, '12.09', 'An analyst cannot open vendor documents', !noRole.ok, noRole.error ?? '');

  await sa.rpc('startReview', P.appId, 'x');
  const rq = await sa.rpc('requestDocuments', P.appId, ['GST certificate'], 'Please send a clear GST certificate', 'x');
  check(M, '12.10', 'Admin requests a document', rq.ok, rq.error ?? '');
  const meReq = await until(async () => { const r = await vendorApi('GET', '/me', P.idToken); return r.json?.vendor?.state === 'DOCUMENTS_REQUESTED' ? r : null; }, 40000, 2000);
  check(M, '12.11', 'Vendor status screen data shows DOCUMENTS_REQUESTED with the missing list', !!meReq && (meReq.json.vendor.requestedDocuments ?? []).includes('GST certificate'), JSON.stringify(meReq?.json?.vendor?.requestedDocuments));
  const re = await vendorApi('POST', '/documents', P.idToken, { key: 'gst', dataUrl: PNG });
  check(M, '12.12', 'Vendor re-uploads the requested document and goes back to review', re.status === 200 && re.json?.resubmitted === true, `${re.status} resubmitted ${re.json?.resubmitted}`);
  const meBack = await until(async () => { const r = await vendorApi('GET', '/me', P.idToken); return r.json?.vendor?.state === 'SUBMITTED' ? r : null; }, 40000, 2000);
  check(M, '12.13', 'Application returns to SUBMITTED after the re-upload', !!meBack, meBack?.json?.vendor?.state ?? 'not yet');

  // ---- Approved vendor flows ----
  const [V, W] = await approvedVendors(sa, [{ n: 32 }, { n: 33 }]);
  for (const v of [V, W]) {
    await vendorApi('POST', '/status', v.idToken, { isOnline: true });
    await vendorApi('PUT', '/inventory', v.idToken, { items: [{ productId: 'p-serum', stock: 10, isAvailable: true, batchNo: 'B-42', expiryDate: '2027-06-30' }, { productId: 'p-cream', stock: 10, isAvailable: true }] });
  }
  const invGet = await vendorApi('GET', '/inventory', V.idToken);
  const serum = (invGet.json?.items ?? []).find((i) => i.productId === 'p-serum');
  check(M, '12.14', 'Stock line keeps batch and expiry, and a save without them keeps them', serum?.batchNo === 'B-42' && serum?.expiryDate === '2027-06-30', JSON.stringify(serum));
  const badExp = await vendorApi('PUT', '/inventory', V.idToken, { items: [{ productId: 'p-serum', stock: 5, isAvailable: true, expiryDate: 'soon' }] });
  check(M, '12.15', 'A bad expiry date is refused', badExp.status === 400, `${badExp.status}`);
  await vendorApi('PUT', '/inventory', V.idToken, { items: [{ productId: 'p-serum', stock: 9, isAvailable: true }] });
  const kept = await get(`vendors/${V.uid}/vendorInventory/p-serum`);
  check(M, '12.16', 'Batch and expiry survive a plain stock edit', kept?.batchNo === 'B-42' && kept?.expiryDate === '2027-06-30', JSON.stringify({ b: kept?.batchNo, e: kept?.expiryDate }));
  await vendorApi('PUT', '/inventory', V.idToken, { items: [{ productId: 'p-serum', stock: 10, isAvailable: true }] });

  const customer = await makeCustomer('+919812345679');
  const placed = await placeOrder(customer, [{ productId: 'p-serum', quantity: 2 }, { productId: 'p-cream', quantity: 1 }]);
  const orderId = placed.json?.orderId;
  const list = await vendorApi('GET', '/orders?since=0', V.idToken);
  const offer = (list.json?.offers ?? []).find((o) => o.orderId === orderId);
  check(M, '12.17', 'Offer carries an expiry time (placed + 10 minutes) for the countdown', !!offer && offer.offerExpiresAt - offer.placedAt === 600000, JSON.stringify({ e: offer?.offerExpiresAt, p: offer?.placedAt }));

  // Give back: V accepts, then gives the order back; W can take it.
  const acc = await vendorApi('POST', `/orders/${orderId}/accept`, V.idToken, {});
  check(M, '12.18', 'Vendor accepts the order (stock 10 -> 8)', acc.status === 200 && (await get(`vendors/${V.uid}/vendorInventory/p-serum`))?.stock === 8, `${acc.status}`);
  const cancelBad = await vendorApi('POST', `/orders/${orderId}/cancel`, V.idToken, { reason: 'NOPE' });
  check(M, '12.19', 'Give-back needs a valid reason', cancelBad.status === 400, `${cancelBad.status}`);
  const cancel = await vendorApi('POST', `/orders/${orderId}/cancel`, V.idToken, { reason: 'OUT_OF_STOCK' });
  const afterCancel = await get(`orders/${orderId}`);
  check(M, '12.20', 'Give-back returns the order to PLACED, unassigned, with the reason recorded', cancel.status === 200 && afterCancel?.status === 'PLACED' && !afterCancel?.vendorUid && afterCancel?.dispatch?.declines?.some((d) => d.reason === 'OUT_OF_STOCK'), `${cancel.status} ${afterCancel?.status}`);
  check(M, '12.21', 'Give-back returns the vendor stock (back to 10)', (await get(`vendors/${V.uid}/vendorInventory/p-serum`))?.stock === 10, `stock ${(await get(`vendors/${V.uid}/vendorInventory/p-serum`))?.stock}`);
  const vSees = await vendorApi('GET', '/orders?since=0', V.idToken);
  const wSees = await vendorApi('GET', '/orders?since=0', W.idToken);
  check(M, '12.22', 'The order is offered again to the other store but not to the one that gave it back', !(vSees.json?.offers ?? []).some((o) => o.orderId === orderId) && (wSees.json?.offers ?? []).some((o) => o.orderId === orderId), '');

  // Pickup code flow with W.
  const accW = await vendorApi('POST', `/orders/${orderId}/accept`, W.idToken, {});
  const pk = await vendorApi('POST', `/orders/${orderId}/packed`, W.idToken, { checkedProductIds: ['p-serum', 'p-cream'] });
  const earlyCode = await vendorApi('POST', `/orders/${orderId}/pickup`, W.idToken, { code: '123456' });
  check(M, '12.23', 'Pickup code cannot be confirmed before the order is ready', accW.status === 200 && pk.status === 200 && earlyCode.status === 409, `${earlyCode.status} ${earlyCode.json?.code}`);
  const rd = await vendorApi('POST', `/orders/${orderId}/ready`, W.idToken, {});
  const code = await vendorApi('GET', `/orders/${orderId}/pickup`, W.idToken);
  const readyDoc = await get(`orders/${orderId}`);
  check(M, '12.24', 'Ready for pickup issues a 6-digit code; the order stores only a hash', rd.status === 200 && /^\d{6}$/.test(code.json?.code ?? '') && !JSON.stringify(readyDoc).includes(code.json?.code ?? 'zzz') && typeof readyDoc?.pickup?.codeHash === 'string', `code ${code.json?.code ? 'issued' : 'none'}`);
  const other = await vendorApi('GET', `/orders/${orderId}/pickup`, V.idToken);
  check(M, '12.25', 'Another store cannot read the pickup code (404)', other.status === 404, `${other.status}`);
  const wrong = await vendorApi('POST', `/orders/${orderId}/pickup`, W.idToken, { code: code.json?.code === '000000' ? '111111' : '000000' });
  check(M, '12.26', 'A wrong code is refused and counted', wrong.status === 400 && (await get(`orders/${orderId}`))?.pickup?.attempts === 1, `${wrong.status} ${wrong.json?.error ?? ''}`);
  // Admin overlay and shop status stay consistent: still READY_FOR_PICKUP in both.
  await refresh(sa);
  const adminOrder = ((await sa.rpc('listOrders')).result ?? []).find((o) => o.id === orderId);
  check(M, '12.27', 'Admin overlay shows the order as ready for pickup while the shop says READY_FOR_PICKUP', readyDoc?.status === 'READY_FOR_PICKUP' && ['READY_FOR_PICKUP', 'PREPARING'].includes(adminOrder?.fulfilment), `shop ${readyDoc?.status}, admin ${adminOrder?.fulfilment}`);
  const right = await vendorApi('POST', `/orders/${orderId}/pickup`, W.idToken, { code: code.json?.code });
  const handed = await get(`orders/${orderId}`);
  check(M, '12.28', 'Right code confirms the handover (verifiedAt set, status unchanged, timeline event)', right.status === 200 && handed?.pickup?.verifiedAt > 0 && handed?.status === 'READY_FOR_PICKUP' && handed.events.some((e) => /pickup code confirmed/.test(e.event)), `${right.status}`);
  const again = await vendorApi('GET', `/orders/${orderId}/pickup`, W.idToken);
  check(M, '12.29', 'Once handed over the code is no longer shown', again.json?.code === null && again.json?.verifiedAt > 0, JSON.stringify(again.json));

  // ---- Store pause with reason ----
  const pause = await vendorApi('POST', '/status', W.idToken, { isOnline: false, reason: 'Closing for the day' });
  await refresh(sa);
  const wApp = await get(`vendorApplications/${W.appId}`);
  check(M, '12.30', 'Going offline with a reason stores pauseReason and pausedAt', pause.status === 200 && wApp?.pauseReason === 'Closing for the day' && wApp?.pausedAt > 0, `${pause.status}`);
  const wAdmin = await adminVendor(W.appId);
  check(M, '12.31', 'Admin Vendors shows the store closed with the reason', JSON.stringify(wAdmin ?? {}).includes('Closing for the day'), JSON.stringify(wAdmin?.pauseReason ?? wAdmin?.availability ?? null));
  await vendorApi('POST', '/status', W.idToken, { isOnline: true });
  check(M, '12.32', 'Going online clears the pause reason', (await get(`vendorApplications/${W.appId}`))?.pauseReason == null, '');

  // ---- Earnings and payouts ----
  const none = await vendorApi('GET', '/payouts', V.idToken);
  check(M, '12.33', 'Before a commission rate is set the vendor sees no net earnings (honest null)', none.json?.summary?.commissionPercent === null && none.json?.summary?.netEarnings === null, JSON.stringify(none.json?.summary));
  const rate = await sa.rpc('setCommissionRate', 10, 'x');
  check(M, '12.34', 'Admin sets the commission rate', rate.ok, rate.error ?? '');
  const cfg = await get('admin_config/financeSettings');
  check(M, '12.35', 'Rate is stored where the vendor ledger reads it', cfg?.value?.commissionPercent === 10, JSON.stringify(cfg));
  ctx.staff.support.autoStepUp = true;
  const noRate = await ctx.staff.support.rpc('setCommissionRate', 12, 'x');
  check(M, '12.36', 'A support agent cannot change the commission rate', !noRate.ok, noRate.error ?? '');

  const now = Date.now();
  await fs.doc(`orders/${orderId}`).update({ status: 'DELIVERED', deliveredAt: now, updatedAt: now });
  const gen0 = await sa.rpc('generateVendorSettlements', { from: '2026-12-01', to: '2026-12-31' }, 'x');
  check(M, '12.37', 'Admin generates settlements from delivered orders (1 vendor, gross 1300, commission 130)', gen0.ok && gen0.result?.created?.length === 1 && gen0.result.created[0].gross === 1300 && gen0.result.created[0].commission === 130 && gen0.result.created[0].netPayout === 1170, gen0.error ?? JSON.stringify(gen0.result?.created?.[0] ?? {}));
  const gen1 = await sa.rpc('generateVendorSettlements', { from: '2026-12-01', to: '2026-12-31' }, 'x');
  check(M, '12.38', 'Running it again never double-settles', (gen1.ok ? gen1.result?.created?.length === 0 : /already in a settlement/.test(gen1.error ?? '')), JSON.stringify(gen1.result ?? gen1.error));
  const stl = gen0.result?.created?.[0];
  const batch = await sa.rpc('createPayoutBatch', [stl?.id], 'x');
  const appr = await sa.rpc('approvePayoutBatch', batch.result?.id, 'x');
  const sent = await sa.rpc('sendPayoutBatch', batch.result?.id, 'x');
  const mid = await vendorApi('GET', '/payouts', W.idToken);
  const pend = (mid.json?.settlements ?? []).find((s) => s.id === stl?.id);
  check(M, '12.39', 'Vendor sees the settlement as not yet paid while the batch is in progress', batch.ok && appr.ok && sent.ok && !!pend && pend.status !== 'RELEASED' && mid.json?.summary?.settled === 0, `${pend?.status} ${batch.error ?? ''}${appr.error ?? ''}${sent.error ?? ''}`);
  const conf = await sa.rpc('confirmPayoutBatch', batch.result?.id, 'UTR-E2E-1', 'x', 'idem-e2e-1');
  check(M, '12.40', 'Admin confirms the batch', conf.ok, conf.error ?? '');
  await sleep(2500);
  const fin = await until(async () => { const r = await vendorApi('GET', '/payouts', W.idToken); return r.json?.summary?.settled === 1170 ? r : null; }, 135000, 5000);
  const s = fin?.json?.summary;
  check(M, '12.41', 'Vendor ledger: net 1170, commission 10%, paid 1170, balance 0, settlement RELEASED', !!fin && s.netEarnings === 1170 && s.commissionPercent === 10 && s.balanceDue === 0 && fin.json.settlements.find((x) => x.id === stl.id)?.status === 'RELEASED', JSON.stringify(s ?? 'ledger cache not refreshed in 135 s'));
  check(M, '12.42', 'Vendor earnings by day and week', (fin?.json?.daily?.[0]?.net === 1170) && fin?.json?.weekly?.[0]?.orders === 1, JSON.stringify({ d: fin?.json?.daily?.[0], w: fin?.json?.weekly?.[0] }));
  check(M, '12.43', 'No full bank or PAN data in the ledger response', !/ABCDE1234F|HDFC0001234|accountNumber/.test(JSON.stringify(fin?.json ?? {})), '');

  // ---- Suspended is read-only ----
  const susp = await sa.rpc('setVendorOperational', W.appId, 'SUSPENDED', 'Policy check', 'x');
  if (susp.ok) {
    const t = await until(async () => { const r = await vendorApi('GET', '/me', W.idToken); return r.json?.vendor?.state === 'SUSPENDED' ? r : null; }, 40000, 2000);
    const doc = await vendorApi('POST', '/documents', W.idToken, { key: 'gst', dataUrl: PNG });
    const pk2 = await vendorApi('POST', `/orders/${orderId}/pickup`, W.idToken, { code: '123456' });
    check(M, '12.44', 'A suspended vendor cannot upload documents or confirm pickups (read-only)', !!t && doc.status === 409 && pk2.status === 403, `${doc.status}/${pk2.status}`);
  } else {
    check(M, '12.44', 'Suspend vendor (method names)', false, susp.error ?? 'could not suspend');
  }
}

async function fresh(v) { return v; }
