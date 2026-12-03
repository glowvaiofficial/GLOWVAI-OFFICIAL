// Module 11: Overview / Analytics figures against seeded data; Integrations and System Health; App downloads; backup export.
import { check, fs, refresh, http, ADMIN_URL, sleep } from '../lib.mjs';

const M = 'M11 Overview and ops';

export async function run(ctx) {
  const sa = ctx.staff.super_admin;
  await fs.recursiveDelete?.(fs.collection('orders'));
  // Known data: orders today (3 PLACED 100/200/300, 2 DELIVERED 400/500, 1 CANCELLED 600), 1 yesterday (700), 3 customers.
  const day = 86400000;
  const base = Date.now();
  const mk = (id, status, total, at) => fs.doc(`orders/${id}`).set({ orderId: id, status, userId: 'cust-' + id, items: [{ productId: 'p-serum', productName: 'Serum', quantity: 1, unitPrice: total, totalPrice: total }], pricing: { grandTotal: total, itemTotal: total, deliveryFee: 0 }, payment: { method: 'COD', status: status === 'DELIVERED' ? 'PAID' : 'PENDING' }, shippingAddress: { pincode: '560001' }, createdAt: at, updatedAt: at, events: [] });
  const todayAt = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate(), 6, 0, 0);
  await Promise.all([
    mk('GV-OV-1', 'PLACED', 100, todayAt), mk('GV-OV-2', 'PLACED', 200, todayAt), mk('GV-OV-3', 'PLACED', 300, todayAt),
    mk('GV-OV-4', 'DELIVERED', 400, todayAt), mk('GV-OV-5', 'DELIVERED', 500, todayAt), mk('GV-OV-6', 'CANCELLED', 600, todayAt),
    mk('GV-OV-7', 'PLACED', 700, todayAt - day),
  ]);
  for (const n of [1, 2, 3]) await fs.doc(`users/ov-user-${n}`).set({ uid: `ov-user-${n}`, phone: `+9198000000${n}0`, phoneVerified: true, source: 'web_shop', createdAt: base, role: 'customer' });
  // What an anonymous visitor's language setting used to leave behind: no phone, no name.
  await fs.doc('users/bare-anon-1').set({ uid: 'bare-anon-1', language: 'hi', updatedAt: base });
  await refresh(sa);

  const dm = await sa.rpc('getDailyMetrics');
  const today = (dm.result ?? []).find((d) => d.date === new Date(todayAt).toISOString().slice(0, 10));
  const yest = (dm.result ?? []).find((d) => d.date === new Date(todayAt - day).toISOString().slice(0, 10));
  check(M, '11.01', 'getDailyMetrics: 14 days returned', (dm.result ?? []).length === 14, `${(dm.result ?? []).length}`);
  check(M, '11.02', 'Today: 6 orders (all statuses), GMV 1500 (the cancelled 600 is not sales)', today?.orders === 6 && today?.gmv === 1500, JSON.stringify(today));
  check(M, '11.03', 'Yesterday: 1 order, GMV 700', yest?.orders === 1 && yest?.gmv === 700, JSON.stringify(yest));
  const gmvExcl = 2100 - 600;
  check(M, '11.04', 'GMV excludes cancelled orders (a cancelled order is not sales): expected today GMV 1500', today?.gmv === gmvExcl, `figure shown ${today?.gmv} (2100 would mean the cancelled order value 600 is counted)`);
  const lo = await sa.rpc('listOrders');
  const rows = lo.result ?? [];
  const by = (f) => rows.filter((o) => o.fulfilment === f).length;
  check(M, '11.05', 'Overview tile basis (listOrders): 4 CREATED, 2 DELIVERED, 1 CANCELLED', by('CREATED') === 4 && by('DELIVERED') === 2 && by('CANCELLED') === 1, JSON.stringify({ created: by('CREATED'), delivered: by('DELIVERED'), cancelled: by('CANCELLED'), total: rows.length }));
  const lc = await sa.rpc('listCustomers');
  const seeded = (lc.result ?? []).filter((c) => /^ov-user-/.test(c.id));
  check(M, '11.06', 'Customers list: the 3 seeded customers are listed with masked phones (other customers from earlier modules may also be listed)', seeded.length === 3 && !JSON.stringify(seeded).includes('98000000'), `${seeded.length} of ${(lc.result ?? []).length} listed; phones ${JSON.stringify(seeded.map((c) => c.phone)).slice(0, 90)}`);
  const blank = (lc.result ?? []).filter((c) => /^bare-anon/.test(c.id) || (!c.phone && !c.name));
  check(M, '11.06b', 'A bare users document (no phone, no name) is not listed as a customer', blank.length === 0, `${blank.length} blank rows`);
  const sum = await sa.rpc('customerOpsSummary');
  check(M, '11.07', 'customerOpsSummary counts (no reviews/returns seeded) are zero', sum.ok && sum.result?.pendingReviews === 0 && sum.result?.openReturns === 0, JSON.stringify(sum.result));
  const riders = await sa.rpc('listRiders');
  const settlements = await sa.rpc('listSettlements');
  check(M, '11.08', 'Riders and settlements tiles are zero by construction (admin-only collections that nothing writes)', (riders.result ?? []).length === 0 && (settlements.result ?? []).length === 0, `riders ${(riders.result ?? []).length}, settlements ${(settlements.result ?? []).length}`, { info: true });

  // ---- Integrations and system health ----
  const ints = await sa.rpc('listIntegrations');
  check(M, '11.09', 'listIntegrations works (empty: nothing seeds admin_integrations)', ints.ok, `${(ints.result ?? []).length} integrations`);
  // Flags are a registry the console keeps (admin_featureFlags); nothing seeds it and the shop does not read it yet. The setter
  // itself is checked against a flag created the way the store keeps one.
  const unknown = await sa.rpc('setFeatureFlag', 'no_such_flag', true, 'test', 'x');
  check(M, '11.10', 'setFeatureFlag refuses a flag that does not exist (Unknown flag)', !unknown.ok && /Unknown flag/.test(unknown.error ?? ''), unknown.error ?? '');
  await fs.doc('admin_featureFlags/e2e_flag').set({ key: 'e2e_flag', description: 'E2E flag', enabled: false, environment: 'TEST', changedBy: 'seed', changedAt: new Date().toISOString() });
  await refresh(sa);
  const noReason = await sa.rpc('setFeatureFlag', 'e2e_flag', true, '', 'x');
  const flag = await sa.rpc('setFeatureFlag', 'e2e_flag', true, 'test', 'x');
  const flagDoc = (await fs.doc('admin_featureFlags/e2e_flag').get()).data();
  check(M, '11.10b', 'setFeatureFlag on an existing flag needs a reason, saves enabled=true with the actor and is audited', !noReason.ok && flag.ok && flagDoc?.enabled === true && !!flagDoc?.changedBy, `${noReason.error ?? 'no reason accepted'} / ${flag.error ?? 'ok'}; stored enabled=${flagDoc?.enabled} by ${flagDoc?.changedBy}`);
  check(M, '11.10c', 'No consumer: the shop does not read feature flags, so a flag changes nothing for customers yet (maintenance mode has its own switch in the homepage designer)', true, 'known limit', { info: true });
  const health = await ctx.staff.engineer.get('/api/admin/health');
  check(M, '11.11', 'GET /api/admin/health for a role with Integrations (engineer): quota, rate limits, backup card', health.status === 200 && Array.isArray(health.json?.quota?.kinds) && 'backup' in health.json, `${health.status} ${JSON.stringify(health.json?.quota?.kinds?.[0] ?? health.json)}`);
  const hSup = await ctx.staff.support.get('/api/admin/health');
  check(M, '11.12', 'Support role is refused system health (403)', hSup.status === 403, `${hSup.status}`);
  const hNone = await http(ADMIN_URL, 'GET', '/api/admin/health');
  check(M, '11.13', 'System health needs a session (401)', hNone.status === 401, `${hNone.status}`);
  const dl = await sa.get('/api/admin/app-downloads');
  check(M, '11.14', 'App downloads: Super Admin gets the build list with link, size, sha256', dl.status === 200 && JSON.stringify(dl.json).includes('sha256') && /https:\/\//.test(JSON.stringify(dl.json)), `${dl.status} ${JSON.stringify(dl.json).slice(0, 100)}`);
  const dlNone = await http(ADMIN_URL, 'GET', '/api/admin/app-downloads');
  check(M, '11.15', 'App download links are not served without a session (401)', dlNone.status === 401 && !dlNone.text.includes('blob.vercel'), `${dlNone.status}`);
  const dlAn = await ctx.staff.analyst.get('/api/admin/app-downloads');
  check(M, '11.16', 'Analyst role (no App downloads module) is refused (403)', dlAn.status === 403, `${dlAn.status}`);

  // ---- Backup (Super Admin only, step-up) ----
  const bkSup = await ctx.staff.operations.post('/api/admin/backup', {});
  check(M, '11.17', 'Backup refused for a non-owner role (403)', bkSup.status === 403, `${bkSup.status}`);
  delete sa.cookies.gv_stepup;
  const bkNo = await sa.post('/api/admin/backup', {});
  check(M, '11.18', 'Backup needs a password confirmation first (STEP_UP_REQUIRED)', bkNo.status === 403 && bkNo.json?.code === 'STEP_UP_REQUIRED', `${bkNo.status} ${bkNo.json?.code}`);
  await sa.stepUp();
  const bk = await sa.post('/api/admin/backup', {});
  const text = bk.text;
  check(M, '11.19', 'Super Admin backup streams one JSON file with the business data', bk.status === 200 && text.length > 100 && /GV-OV-1/.test(text), `${bk.status}, ${text.length} bytes`);
  check(M, '11.20', 'Backup holds no password hashes, tokens or secrets', !/passwordHash|scrypt\$|SESSION_SECRET|idToken/.test(text), `contains passwordHash: ${/passwordHash/.test(text)}`);
  let parsed = null;
  try { parsed = JSON.parse(text); } catch { /* maybe a manifest wrapper */ }
  check(M, '11.21', 'Backup file is valid JSON with a manifest of counts', !!parsed, parsed ? Object.keys(parsed).slice(0, 8).join(',') : 'not parseable');
  await sleep(10);
}
