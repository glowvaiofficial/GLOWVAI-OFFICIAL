// Module 1: Vendors. Vendor registers -> vendorApplications -> admin queue -> approve -> vendor API access -> reject /
// suspend / pause -> what the vendor can still do. Document review and KYC fields.
import { check, fs, get, vendorApi, emailSignUp, sleep } from '../lib.mjs';
import { makeVendor, seedProducts, APPLICATION } from '../seed.mjs';

const M = 'M1 Vendors';

export async function run(ctx) {
  const sa = ctx.staff.super_admin;
  await seedProducts();

  // ---- Registration ----
  const unverified = await emailSignUp('unverified@e2e-b.test', 'Passw0rd!vendor', { verified: false });
  const me0 = await vendorApi('GET', '/me', unverified.idToken);
  check(M, '1.01', 'Unverified vendor can call GET /me (state NO_APPLICATION)', me0.status === 200 && me0.json?.vendor?.state === 'NO_APPLICATION', `status ${me0.status} state ${me0.json?.vendor?.state}`);
  const ord0 = await vendorApi('GET', '/orders?since=0', unverified.idToken);
  check(M, '1.02', 'Unverified vendor refused on other routes (EMAIL_NOT_VERIFIED)', ord0.status === 403 && ord0.json?.code === 'EMAIL_NOT_VERIFIED', `status ${ord0.status} code ${ord0.json?.code}`);

  const A = await makeVendor(1); // approve path
  const B = await makeVendor(2); // reject path
  const C = await makeVendor(3); // suspend path
  const D = await makeVendor(4); // pause path
  const E = await makeVendor(5); // documents requested
  Object.assign(ctx, { vendors: { A, B, C, D, E } });
  check(M, '1.03', 'POST /api/vendor/application creates the application', [A, B, C, D, E].every((v) => v.applyStatus === 200), `statuses ${[A, B, C, D, E].map((v) => v.applyStatus)}`);
  const appDoc = await get(`vendorApplications/${A.appId}`);
  check(M, '1.04', 'vendorApplications/VAPP-{uid} written with PENDING_APPROVAL', appDoc?.status === 'PENDING_APPROVAL' && appDoc?.applicantUid === A.uid, `doc status ${appDoc?.status}`);
  check(M, '1.05', 'Application keeps masked bank (IFSC masked, last 4 only), no full account', appDoc?.bank?.ifsc?.includes('•') && appDoc?.bank?.accLast4 === '1234' && !('accountNumber' in (appDoc?.bank ?? {})), JSON.stringify(appDoc?.bank));

  // ---- Admin queue ----
  const list = await sa.rpc('listVendors');
  const row = (id) => (list.result ?? []).find((v) => v.id === id);
  const ra = row(A.appId);
  check(M, '1.06', 'Admin Vendors queue lists the application (SUBMITTED)', !!ra && ra.applicationStatus === 'SUBMITTED', `status ${list.status}, row ${ra?.applicationStatus}`);
  check(M, '1.07', 'Admin row carries GST, registration, masked PAN and bank, service pincodes', !!ra && ra.gstNumber && ra.panMasked && ra.bank?.ifscMasked && ra.servicePincodes?.length === 2, JSON.stringify({ gst: ra?.gstNumber, pan: ra?.panMasked, pins: ra?.servicePincodes }));
  check(M, '1.08', 'Admin KYC field is read from the application: PENDING once the PAN and the bank account are submitted (never VERIFIED until staff verify it)', ra?.kycStatus === 'PENDING', `kyc ${ra?.kycStatus}`);
  const docs0 = Object.fromEntries((ra?.documents ?? []).map((d) => [d.name, d.status]));
  check(M, '1.09', 'Document checklist derived: GST present, licence present, Bank proof MISSING', docs0['GST certificate'] === 'PRESENT' && docs0['Shop licence'] === 'PRESENT' && docs0['Bank proof'] === 'MISSING', JSON.stringify(docs0));

  // Vendor sees SUBMITTED; no access to operational routes yet.
  const meA = await vendorApi('GET', '/me', A.idToken);
  check(M, '1.10', 'Vendor /me shows SUBMITTED before any decision', meA.json?.vendor?.state === 'SUBMITTED', meA.json?.vendor?.state);
  const invA0 = await vendorApi('GET', '/inventory', A.idToken);
  check(M, '1.11', 'Unapproved vendor refused on /inventory (NOT_APPROVED)', invA0.status === 403 && invA0.json?.code === 'NOT_APPROVED', `${invA0.status} ${invA0.json?.code}`);
  const onl0 = await vendorApi('POST', '/status', A.idToken, { isOnline: true });
  check(M, '1.12', 'Unapproved vendor cannot go online', onl0.status === 403, `${onl0.status} ${onl0.json?.code}`);

  // ---- Approval gates (KYC and documents) ----
  const early = await sa.rpc('decideApplication', A.appId, 'APPROVE', 'early', 'x');
  check(M, '1.13', 'Approve refused while KYC not verified', !early.ok && /KYC must be verified/.test(early.error ?? ''), early.error);
  const kycEarly = await sa.rpc('setKyc', A.appId, 'VERIFIED', '', 'x');
  check(M, '1.14', 'KYC cannot be verified while Bank proof is missing', !kycEarly.ok && /Bank proof/.test(kycEarly.error ?? ''), kycEarly.error);
  const rv = await sa.rpc('startReview', A.appId, 'x');
  check(M, '1.15', 'startReview -> UNDER_REVIEW', rv.ok && rv.result?.applicationStatus === 'UNDER_REVIEW', rv.error ?? rv.result?.applicationStatus);
  const sd = await sa.rpc('setDocument', A.appId, 'Bank proof', 'PRESENT', 'Checked cancelled cheque', 'x');
  check(M, '1.16', 'Document review: Bank proof marked PRESENT', sd.ok, sd.error);
  const sk = await sa.rpc('setKyc', A.appId, 'VERIFIED', 'KYC ok', 'x');
  check(M, '1.17', 'setKyc VERIFIED works once documents are present', sk.ok && sk.result?.kycStatus === 'VERIFIED', sk.error);
  const overlayMid = await get(`admin_vendors/${A.appId}`);
  check(M, '1.18', 'admin_vendors overlay stores kycStatus and documents', overlayMid?.kycStatus === 'VERIFIED' && Array.isArray(overlayMid?.documents), JSON.stringify({ kyc: overlayMid?.kycStatus, applicationStatus: overlayMid?.applicationStatus }));
  const ap = await sa.rpc('decideApplication', A.appId, 'APPROVE', 'Welcome', 'x');
  check(M, '1.19', 'decideApplication APPROVE -> APPROVED + ACTIVE', ap.ok && ap.result?.applicationStatus === 'APPROVED' && ap.result?.operationalStatus === 'ACTIVE', ap.error ?? `${ap.result?.applicationStatus}/${ap.result?.operationalStatus}`);
  const ovA = await get(`admin_vendors/${A.appId}`);
  check(M, '1.20', 'Overlay admin_vendors/VAPP-{uid}: applicationStatus APPROVED, operationalStatus ACTIVE, overlayUpdatedAt set', ovA?.applicationStatus === 'APPROVED' && ovA?.operationalStatus === 'ACTIVE' && !!ovA?.overlayUpdatedAt, JSON.stringify({ a: ovA?.applicationStatus, o: ovA?.operationalStatus, at: ovA?.overlayUpdatedAt }));

  // Approve B..E through the same gates; reject B; request documents for E.
  const gate = async (v) => { await sa.rpc('startReview', v.appId, 'x'); await sa.rpc('setDocument', v.appId, 'Bank proof', 'PRESENT', 'ok', 'x'); await sa.rpc('setKyc', v.appId, 'VERIFIED', 'ok', 'x'); return sa.rpc('decideApplication', v.appId, 'APPROVE', 'ok', 'x'); };
  const rej = await sa.rpc('decideApplication', B.appId, 'REJECT', 'GST number does not match', 'x');
  check(M, '1.21', 'Reject needs a reason and sets REJECTED', rej.ok && rej.result?.applicationStatus === 'REJECTED', rej.error);
  const rejNoReason = await sa.rpc('decideApplication', E.appId, 'REJECT', '', 'x');
  check(M, '1.22', 'Reject without a reason is refused', !rejNoReason.ok, rejNoReason.error);
  await sa.rpc('startReview', E.appId, 'x');
  const reqd = await sa.rpc('requestDocuments', E.appId, ['PAN card'], 'Please upload PAN card', 'x');
  check(M, '1.23', 'requestDocuments -> DOCUMENTS_REQUESTED', reqd.ok && reqd.result?.applicationStatus === 'DOCUMENTS_REQUESTED', reqd.error);
  ctx.gateApprove = gate;
  const gc = await gate(C);
  const gd = await gate(D);
  check(M, '1.24', 'Vendors C and D approved through the same gates', gc.ok && gd.ok, `${gc.error ?? ''} ${gd.error ?? ''}`);

  // ---- Propagation to the vendor API (30 s per-instance cache) ----
  const meImmediate = await vendorApi('GET', '/me', A.idToken);
  check(M, '1.25', 'Vendor /me right after approval (cache up to 30 s): record of staleness', true, `state ${meImmediate.json?.vendor?.state} (cache hit means stale)`, { info: true });
  const t0 = Date.now();
  let seen = meImmediate.json?.vendor?.state === 'APPROVED_ACTIVE';
  while (!seen && Date.now() - t0 < 40000) { await sleep(2000); const r = await vendorApi('GET', '/me', A.idToken); seen = r.json?.vendor?.state === 'APPROVED_ACTIVE'; }
  const lag = Math.round((Date.now() - t0) / 1000);
  check(M, '1.26', 'Admin approval reaches the vendor API (/me APPROVED_ACTIVE, canOperate)', seen, `visible after ${lag}s`);
  ctx.timings = { ...(ctx.timings ?? {}), approvalVisibleAfterSec: lag };
  const [mB, mE] = await Promise.all([vendorApi('GET', '/me', B.idToken), vendorApi('GET', '/me', E.idToken)]);
  check(M, '1.27', 'Rejected vendor sees REJECTED with the staff reason', mB.json?.vendor?.state === 'REJECTED' && /GST number/.test(mB.json?.vendor?.reason ?? ''), `${mB.json?.vendor?.state} / ${mB.json?.vendor?.reason}`);
  check(M, '1.28', 'Docs-requested vendor sees DOCUMENTS_REQUESTED + the missing list', mE.json?.vendor?.state === 'DOCUMENTS_REQUESTED' && (mE.json?.vendor?.requestedDocuments ?? []).includes('PAN card'), JSON.stringify({ s: mE.json?.vendor?.state, d: mE.json?.vendor?.requestedDocuments }));
  const invA = await vendorApi('GET', '/inventory', A.idToken);
  const onlA = await vendorApi('POST', '/status', A.idToken, { isOnline: true });
  const ordA = await vendorApi('GET', '/orders?since=0', A.idToken);
  check(M, '1.29', 'Approved vendor: /inventory, /status online and /orders now allowed', invA.status === 200 && onlA.status === 200 && ordA.status === 200, `inv ${invA.status} online ${onlA.status} orders ${ordA.status}`);
  const putA = await vendorApi('PUT', '/inventory', A.idToken, { items: [{ productId: 'p-serum', stock: 5, isAvailable: true }] });
  check(M, '1.30', 'Approved vendor can set stock on a published product', putA.status === 200, `${putA.status} ${putA.json?.code ?? ''}`);
  const rejOrd = await vendorApi('GET', '/orders?since=0', B.idToken);
  check(M, '1.31', 'Rejected vendor refused on /orders', rejOrd.status === 403, `${rejOrd.status} ${rejOrd.json?.code}`);

  // Resubmission after a rejection goes back to the queue.
  await sleep(1200);
  const resub = await vendorApi('POST', '/application', B.idToken, APPLICATION(2, { storeName: 'E2E Store 2 resubmitted' }));
  check(M, '1.32', 'Rejected vendor may resubmit (back to SUBMITTED)', resub.status === 200 && resub.json?.vendor?.state === 'SUBMITTED', `${resub.status} ${resub.json?.vendor?.state}`);
  const approvedLocked = await vendorApi('POST', '/application', A.idToken, APPLICATION(1));
  check(M, '1.33', 'Approved vendor application is locked (APPLICATION_LOCKED)', approvedLocked.status === 409 && approvedLocked.json?.code === 'APPLICATION_LOCKED', `${approvedLocked.status} ${approvedLocked.json?.code}`);

  // ---- Suspend / pause ----
  for (const v of [C, D]) {
    await vendorApi('POST', '/status', v.idToken, { isOnline: true });
    await vendorApi('PUT', '/inventory', v.idToken, { items: [{ productId: 'p-serum', stock: 5, isAvailable: true }] });
  }
  const susp = await sa.rpc('setVendorOperational', C.appId, 'SUSPENDED', 'Policy breach', 'x');
  const paus = await sa.rpc('setVendorOperational', D.appId, 'PAUSED', 'Holiday', 'x');
  check(M, '1.34', 'Admin suspend and pause accepted (reason required)', susp.ok && paus.ok, `${susp.error ?? ''} ${paus.error ?? ''}`);
  const noReason = await sa.rpc('setVendorOperational', A.appId, 'SUSPENDED', '', 'x');
  check(M, '1.35', 'Suspend without a reason refused', !noReason.ok, noReason.error);
  const overlayC = await get(`admin_vendors/${C.appId}`);
  check(M, '1.36', 'Overlay shows operationalStatus SUSPENDED', overlayC?.operationalStatus === 'SUSPENDED', overlayC?.operationalStatus);
  const t1 = Date.now();
  let sSeen = false;
  while (!sSeen && Date.now() - t1 < 40000) { const r = await vendorApi('GET', '/me', C.idToken); sSeen = r.json?.vendor?.state === 'SUSPENDED'; if (!sSeen) await sleep(2000); }
  check(M, '1.37', 'Suspension reaches the vendor API (/me SUSPENDED, canOperate false)', sSeen, `after ${Math.round((Date.now() - t1) / 1000)}s`);
  const mD = await vendorApi('GET', '/me', D.idToken);
  check(M, '1.38', 'Pause reaches the vendor API (APPROVED_PAUSED)', mD.json?.vendor?.state === 'APPROVED_PAUSED' && mD.json?.vendor?.canOperate === false, mD.json?.vendor?.state);

  const cStatus = await vendorApi('POST', '/status', C.idToken, { isOnline: true });
  check(M, '1.39', 'Suspended vendor cannot go online', cStatus.status === 403, `${cStatus.status} ${cStatus.json?.code}`);
  const cOrders = await vendorApi('GET', '/orders?since=0', C.idToken);
  check(M, '1.40', 'Suspended vendor can still READ /orders (approved flag stays true): documents what it sees', true, `status ${cOrders.status}`, { info: true });
  const cInvGet = await vendorApi('GET', '/inventory', C.idToken);
  const cInvPut = await vendorApi('PUT', '/inventory', C.idToken, { items: [{ productId: 'p-serum', stock: 99, isAvailable: true }] });
  check(M, '1.41', 'Suspended vendor must NOT be able to change stock (PUT /inventory)', cInvPut.status === 403, `GET ${cInvGet.status}, PUT ${cInvPut.status} ${cInvPut.json?.code ?? ''}`, { gap: true });
  const cReq = await vendorApi('POST', '/product-requests', C.idToken, { name: 'New thing', brand: 'Brand B', category: 'skincare', mrp: 200, reason: 'Customers ask for it' });
  check(M, '1.42', 'Suspended vendor must NOT be able to file product requests', cReq.status === 403, `${cReq.status} ${cReq.json?.code ?? ''}`, { gap: true });
  const cPay = await vendorApi('GET', '/payouts', C.idToken);
  check(M, '1.43', 'Suspended vendor can still READ its own payouts (read-only, kept by design: money owed stays visible)', true, `${cPay.status}`, { info: true });
  const cRet = await vendorApi('GET', '/returns', C.idToken);
  check(M, '1.44', 'Suspended vendor can still READ its returns list (read-only)', true, `${cRet.status}`, { info: true });
  const dStatus = await vendorApi('POST', '/status', D.idToken, { isOnline: true });
  check(M, '1.45', 'Paused vendor cannot go online', dStatus.status === 403, `${dStatus.status}`);
  const dPut = await vendorApi('PUT', '/inventory', D.idToken, { items: [{ productId: 'p-serum', stock: 7, isAvailable: true }] });
  check(M, '1.46', 'Paused vendor may still edit stock (by design: approved)', dPut.status === 200, `${dPut.status}`);

  // Reactivate C and confirm it works again.
  const react = await sa.rpc('setVendorOperational', C.appId, 'ACTIVE', 'Cleared', 'x');
  check(M, '1.47', 'Reactivate suspended vendor accepted', react.ok, react.error);
  const t2 = Date.now();
  let rSeen = false;
  while (!rSeen && Date.now() - t2 < 40000) { const r = await vendorApi('GET', '/me', C.idToken); rSeen = r.json?.vendor?.state === 'APPROVED_ACTIVE'; if (!rSeen) await sleep(2000); }
  check(M, '1.48', 'Reactivation reaches the vendor API', rSeen, `after ${Math.round((Date.now() - t2) / 1000)}s`);

  // Profile overlay vs vendor fields
  const prof = await sa.rpc('updateVendorProfile', A.appId, { serviceArea: '999999', hours: '10:00 to 20:00' }, 'Align hours', 'x');
  const ovProf = await get(`admin_vendors/${A.appId}`);
  const appAfter = await get(`vendorApplications/${A.appId}`);
  // The vendor API honours the overlay (hours and pincodes) after its 30 s per-instance cache window.
  const t3 = Date.now();
  let meApp = null;
  while (Date.now() - t3 < 45000) { const r = await vendorApi('GET', '/me', A.idToken); meApp = r.json?.vendor?.application; if ((meApp?.servicePincodes ?? []).includes('999999') && meApp?.operatingHours?.openTime === '10:00') break; await sleep(3000); }
  check(M, '1.49', 'Admin profile edit (service area / hours) reaches the vendor API (/me servicePincodes, operatingHours)', prof.ok && (meApp?.servicePincodes ?? []).join() === '999999' && meApp?.operatingHours?.openTime === '10:00' && meApp?.operatingHours?.closeTime === '20:00', `after ${Math.round((Date.now() - t3) / 1000)}s: overlay serviceArea=${ovProf?.serviceArea}; vendor /me pincodes=${JSON.stringify(meApp?.servicePincodes)} hours=${JSON.stringify(meApp?.operatingHours)}; own application doc unchanged=${JSON.stringify(appAfter?.servicePincodes)}`);
  const audit = (await sa.rpc('listAudit', 200)).result ?? [];
  check(M, '1.50', 'Audit trail holds vendor.status_change for the suspension with the actor name', audit.some((e) => e.action === 'vendor.status_change' && e.entity === C.appId && e.actor === sa.name), `entries ${audit.length}`);

  // Admin Vendors list freshness: its read window for this list is 10 s. Prime the cache, a new vendor applies, and the list shows
  // the new application within one window (before: up to 60 s).
  await sa.rpc('listVendors');
  const F = await makeVendor(9);
  const tF = Date.now();
  let seenF = false;
  while (!seenF && Date.now() - tF < 25000) { const r = await sa.rpc('listVendors'); seenF = (r.result ?? []).some((v) => v.id === F.appId); if (!seenF) await sleep(2000); }
  check(M, '1.51', 'A vendor who has just applied shows in the admin Vendors list within the 10 s read window', seenF, `visible after ${Math.round((Date.now() - tF) / 1000)}s`);
}
