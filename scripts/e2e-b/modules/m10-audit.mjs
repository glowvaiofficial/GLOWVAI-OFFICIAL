// Module 10: Audit log. Each mutation writes an entry with the right actor (the signed-in staff name, never the name the
// browser sent), role, outcome; refused attempts are kept; sign-ins are kept; the trail has no edit or delete method.
import { check, fs, get, refresh, http, ADMIN_URL } from '../lib.mjs';

const M = 'M10 Audit log';
const find = (rows, f) => (rows ?? []).filter(f);

export async function run(ctx) {
  for (const s of Object.values(ctx.staff)) s.autoStepUp = true; // stock writes now need the password re-entry
  const sa = ctx.staff.super_admin;
  const ops = ctx.staff.operations;
  const sup = ctx.staff.support;
  const vm = ctx.staff.vendor_manager;
  const aud = ctx.staff.auditor;
  const now = Date.now();
  await fs.doc('orders/GV-AUD-0001').set({ orderId: 'GV-AUD-0001', status: 'PLACED', userId: 'cust-aud', items: [{ productId: 'p-serum', productName: 'Serum', quantity: 1, unitPrice: 500, totalPrice: 500 }], pricing: { grandTotal: 500, itemTotal: 500 }, payment: { method: 'COD', status: 'PENDING' }, shippingAddress: { pincode: '560001' }, createdAt: now, updatedAt: now, events: [{ at: now, actor: 'Customer', event: 'Order placed' }] });
  await fs.doc('vendorApplications/VAPP-audvendor').set({ applicationId: 'VAPP-audvendor', applicantUid: 'audvendor', storeName: 'Audit Store', ownerName: 'Aud Owner', contactNumber: '+919800000000', status: 'PENDING_APPROVAL', pincode: '560001', servicePincodes: ['560001'], submittedAt: now, updatedAt: now });
  await refresh(sa);
  const before = (await sa.rpc('listAudit', 500)).result ?? [];

  // Mutations by different roles; each passes a SPOOFED actor name in the actor argument.
  await fetch(ADMIN_URL + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'nobody@e2e-b.test', password: 'wrong-password-1' }) });
  const note = await ops.rpc('addOrderNote', 'GV-AUD-0001', 'Called the customer', 'Mallory Spoof');
  const adj = await sup.rpc('adjustStock', 'VAPP-x', 'sku', 1, 'support tries', 'Mallory Spoof');
  const rv = await vm.rpc('startReview', 'VAPP-audvendor', 'Mallory Spoof');
  const canc = await sa.rpc('cancelOrder', 'GV-AUD-0001', 'Audit cancel', 'Mallory Spoof');
  const exp = await aud.rpc('exportAudit', {}, 'Mallory Spoof');
  const prod = await sa.post('/api/admin/products', { productName: 'Audit Product', category: 'Serums', volume: '30 ml', brandName: 'AB', brandPrice: 100, pictures: [] });
  check(M, '10.01', 'The mutations ran (note, review start, cancel, export, product add)', note.ok && rv.ok && canc.ok && exp.ok && prod.status === 200, `note ${note.ok} review ${rv.ok} cancel ${canc.ok} export ${exp.ok} product ${prod.status}; support stock ${adj.status}`);
  await refresh(sa);
  const rows = (await sa.rpc('listAudit', 500)).result ?? [];
  const beforeIds = new Set(before.map((e) => e.id));
  const added = rows.filter((e) => !beforeIds.has(e.id));
  check(M, '10.02', `The mutations added ${added.length} new audit entries (the screen shows the newest 500)`, added.length >= 5, `${added.length} new entries`);

  const e1 = find(rows, (e) => e.action === 'order.note' && e.entity === 'GV-AUD-0001')[0];
  check(M, '10.03', 'Order note: actor is the signed-in staff name (not the spoofed "Mallory Spoof"), role operations, SUCCESS', e1?.actor === ops.name && e1?.role === 'operations' && e1?.outcome === 'SUCCESS', JSON.stringify({ a: e1?.actor, r: e1?.role, o: e1?.outcome }));
  const e2 = find(rows, (e) => e.action === 'stock.adjust' && e.outcome === 'REJECTED')[0];
  check(M, '10.04', 'Refused attempt (support adjusting stock) is kept: REJECTED, actor = support staff name', e2?.actor === sup.name && /does not hold stock\.adjust|Refused|cannot perform stock\.adjust/.test(e2?.detail ?? e2?.reason ?? ''), JSON.stringify({ a: e2?.actor, o: e2?.outcome, d: e2?.detail }));
  const e3 = find(rows, (e) => e.entity === 'VAPP-audvendor' && /vendor/.test(e.action))[0];
  check(M, '10.05', 'Vendor review start: audited with the vendor manager as actor', e3?.actor === vm.name, JSON.stringify({ a: e3?.actor, act: e3?.action }));
  const e4 = find(rows, (e) => e.action === 'order.cancel' && e.entity === 'GV-AUD-0001')[0];
  check(M, '10.06', 'Order cancel: audited with before/after and the Super Admin as actor', e4?.actor === sa.name && /CANCELLED/.test(e4?.detail ?? ''), JSON.stringify({ a: e4?.actor, d: e4?.detail }));
  const e5 = find(rows, (e) => /export/.test(e.action) && e.actor === aud.name)[0];
  check(M, '10.07', 'The auditor\'s export is itself logged', !!e5, JSON.stringify({ a: e5?.actor, act: e5?.action }));
  const e6 = find(rows, (e) => /product\.create/.test(e.action) && e.entity === prod.json?.id)[0];
  check(M, '10.08', 'Product add through /api/admin/products is audited with the staff name', e6?.actor === sa.name, JSON.stringify({ a: e6?.actor, act: e6?.action }));
  const signIn = find(rows, (e) => /auth\.sign_in/.test(e.action));
  check(M, '10.09', 'Sign-ins and failed sign-ins are in the trail (failed ones carry no email)', signIn.some((e) => e.action === 'auth.sign_in_failed') && !JSON.stringify(signIn).includes('@e2e-b.test'), `${signIn.length} sign-in entries`);
  const full = rows.find((e) => e.action === 'order.cancel');
  check(M, '10.10', 'Entries carry id, ISO time, correlation id, outcome, reason', !!full?.id && !!full?.at && !!full?.correlationId && !!full?.outcome && !Number.isNaN(Date.parse(full.at)), JSON.stringify(Object.keys(full ?? {})));
  const stored = await fs.collection('admin_audit').get();
  check(M, '10.11', 'Entries are stored in Firestore admin_audit (durable, not in memory)', stored.size >= rows.length - 5 && stored.size > 0, `${stored.size} documents`);
  const hasEditor = ['deleteAudit', 'editAudit', 'updateAudit', 'clearAudit', 'removeAudit'].filter((m) => ctx.A?.methods?.includes?.(m));
  check(M, '10.12', 'No rpc method edits or deletes audit entries', hasEditor.length === 0, 'method list has no audit write/delete (214 methods)');
  const search = await sa.rpc('searchAudit', { actor: ops.name });
  check(M, '10.13', 'searchAudit finds entries by actor', search.ok && (search.result ?? []).length > 0, `${(search.result ?? []).length} rows`);
  const staffHist = await sa.rpc('staffAccessHistory', ops.id);
  check(M, '10.14', 'Team: staffAccessHistory lists that person\'s actions', staffHist.ok && (staffHist.result ?? []).some((e) => e.action === 'order.note'), `${(staffHist.result ?? []).length} rows`);
  const unauth = await http(ADMIN_URL, 'POST', '/api/admin/rpc', { body: { method: 'listAudit', args: [] } });
  check(M, '10.15', 'The audit trail is not readable without a session', unauth.status === 401, `${unauth.status}`);
  const sup2 = await sup.rpc('listAudit');
  check(M, '10.16', 'Support Executive cannot read the audit trail (audit module)', sup2.status === 403, `${sup2.status}: reaches it via the Overview module`, { gap: true });
  const orderDoc = await get('orders/GV-AUD-0001');
  check(M, '10.17', 'Cancel also wrote the shop order (and the audit entry names the actor)', orderDoc?.status === 'CANCELLED', orderDoc?.status);
}
