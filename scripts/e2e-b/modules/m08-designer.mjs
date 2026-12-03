// Module 8: Homepage Designer. Draft / publish for banners, theme and layout; preview token; seasonal presets; history
// rollback; maintenance mode. Checks what /api/shop/home, /layout and /theme serve.
import { check, get, http, SHOP_URL, shopApi, sleep } from '../lib.mjs';
import { makeCustomer, placeOrder, seedProducts } from '../seed.mjs';

const M = 'M8 Designer';
const pub = (url) => http(SHOP_URL, 'GET', url);

export async function run(ctx) {
  const sa = ctx.staff.super_admin;
  await seedProducts();
  const now = Date.now();

  // ---- Theme ----
  const t0 = await sa.rpc('getTheme');
  const before = await pub('/api/shop/theme');
  check(M, '8.01', 'Shop /api/shop/theme serves the default theme before any publish', before.status === 200, `${before.status} ${JSON.stringify(before.json).slice(0, 140)}`);
  const draftTheme = { ...(t0.result?.draft ?? {}), brand: '#112233' };
  const ts = await sa.rpc('saveThemeDraft', draftTheme, 'x');
  check(M, '8.02', 'saveThemeDraft accepted', ts.ok, ts.error ?? '');
  const mid = await pub('/api/shop/theme');
  check(M, '8.03', 'A saved draft does NOT change the live theme', JSON.stringify(mid.json) === JSON.stringify(before.json), JSON.stringify(mid.json).slice(0, 120));
  const tp = await sa.rpc('publishThemeDraft', 'x');
  check(M, '8.04', 'publishThemeDraft requires a recent password confirmation (audit R5: it does not)', !tp.ok && tp.code === 'STEP_UP_REQUIRED', tp.ok ? 'published without step-up' : `${tp.code} ${tp.error}`, { gap: true });
  if (!tp.ok) { await sa.stepUp(); await sa.rpc('publishThemeDraft', 'x'); delete sa.cookies.gv_stepup; }
  const after = await pub('/api/shop/theme');
  check(M, '8.05', 'Live theme now has the published brand colour #112233', JSON.stringify(after.json).includes('#112233'), JSON.stringify(after.json).slice(0, 160));
  const badTheme = await sa.rpc('saveThemeDraft', { ...draftTheme, brand: 'red' }, 'x');
  check(M, '8.06', 'Invalid colour refused', !badTheme.ok, badTheme.error);

  // ---- Layout ----
  const l0 = await sa.rpc('getLayout', 'mobile');
  const draft = l0.result?.draft;
  const target = (draft?.blocks ?? []).find((b) => b.enabled && b.id !== 'footer');
  const changed = { ...draft, blocks: (draft?.blocks ?? []).map((b) => (b.id === target?.id ? { ...b, enabled: false } : b)) };
  const ls = await sa.rpc('saveLayoutDraft', changed, 'x', 'mobile');
  check(M, '8.07', 'saveLayoutDraft (hide one block on mobile) accepted', ls.ok, ls.error ?? `hiding ${target?.id}`);
  const liveBefore = await pub('/api/shop/layout?device=mobile');
  const idsBefore = (liveBefore.json?.blocks ?? []).map((b) => b.id ?? b);
  check(M, '8.08', 'Draft layout is not live yet', idsBefore.includes(target?.id), `live blocks ${JSON.stringify(idsBefore).slice(0, 140)}`);
  const noStep = await sa.rpc('publishLayoutDraft', 'x', 'mobile');
  check(M, '8.09', 'publishLayoutDraft needs a password confirmation (STEP_UP_REQUIRED)', !noStep.ok && noStep.code === 'STEP_UP_REQUIRED', `${noStep.status} ${noStep.code}`);
  const url = await sa.rpc('getHomePreviewUrl', 'x');
  const token = (url.result?.url ?? '').split('preview=')[1];
  check(M, '8.10', 'getHomePreviewUrl returns a signed preview token', !!token, url.error ?? url.result?.url?.slice(0, 80));
  const prev = await pub(`/api/shop/layout?device=mobile&preview=${token}`);
  const prevIds = (prev.json?.blocks ?? []).map((b) => b.id ?? b);
  check(M, '8.11', 'Preview token shows the DRAFT (block hidden) while the live page still has it', prev.status === 200 && !prevIds.includes(target?.id) && prev.json?.preview === true, `status ${prev.status}, preview=${prev.json?.preview}, has block ${prevIds.includes(target?.id)}`);
  const badTok = await pub('/api/shop/layout?device=mobile&preview=abc.def');
  check(M, '8.12', 'A bad preview token is refused (403), not served the live page', badTok.status === 403, `${badTok.status}`);
  await sa.stepUp();
  const lp = await sa.rpc('publishLayoutDraft', 'x', 'mobile');
  check(M, '8.13', 'publishLayoutDraft works after step-up', lp.ok, lp.error ?? '');
  const liveAfter = await pub('/api/shop/layout?device=mobile');
  const idsAfter = (liveAfter.json?.blocks ?? []).map((b) => b.id ?? b);
  check(M, '8.14', 'Live layout no longer lists the hidden block', !idsAfter.includes(target?.id), `live blocks ${JSON.stringify(idsAfter).slice(0, 140)}`);
  const desk = await pub('/api/shop/layout?device=desktop');
  check(M, '8.15', 'Desktop falls back to the mobile layout until a desktop layout is published (fallback true)', desk.status === 200 && desk.json?.fallback === true, `fallback ${desk.json?.fallback}`);
  const badDevice = await pub('/api/shop/layout?device=tablet');
  check(M, '8.16', 'Unknown device refused (400)', badDevice.status === 400, `${badDevice.status}`);

  // ---- Home banners ----
  const sec = (id, title, over = {}) => ({ id, kind: 'banner', title, subtitle: '', ctaLabel: 'Shop', link: '/shop', image: '', background: '#2854C5', textColor: '#FFFFFF', startsAt: null, endsAt: null, enabled: true, position: 1, ...over });
  const hs = await sa.rpc('saveHomeDraft', [sec('banner-one-live', 'Live banner'), sec('banner-two-later', 'Future banner', { startsAt: now + 3600e3, position: 2 })], 'x');
  check(M, '8.17', 'saveHomeDraft accepted', hs.ok, hs.error ?? '');
  const h0 = await pub('/api/shop/home');
  check(M, '8.18', 'Draft banners are not served to customers', (h0.json?.sections ?? []).length === 0, JSON.stringify(h0.json?.sections));
  delete sa.cookies.gv_stepup; // lock again: the earlier layout publish needed (and used) a password confirmation
  const hp = await sa.rpc('publishHomeDraft', 'x');
  check(M, '8.19', 'publishHomeDraft requires a recent password confirmation (audit R5: it does not)', !hp.ok && hp.code === 'STEP_UP_REQUIRED', hp.ok ? 'published without step-up' : `${hp.code} ${hp.error}`, { gap: true });
  if (!hp.ok) { await sa.stepUp(); await sa.rpc('publishHomeDraft', 'x'); }
  const h1 = await pub('/api/shop/home');
  const titles = (h1.json?.sections ?? []).map((s) => s.title);
  check(M, '8.20', 'Published banners: the live one is served, the scheduled (future) one is not', titles.includes('Live banner') && !titles.includes('Future banner'), JSON.stringify(titles));
  const staffNames = JSON.stringify(h1.json).includes('Tester');
  check(M, '8.21', 'Public home response holds no staff names', !staffNames, '');
  const badSection = await sa.rpc('saveHomeDraft', [sec('x', 'too short id')], 'x');
  check(M, '8.22', 'Invalid banner (short id) refused', !badSection.ok, badSection.error);

  // ---- History and rollback ----
  const hist = await sa.rpc('listSiteHistory', 'theme');
  const row = (hist.result ?? [])[0];
  check(M, '8.23', 'Version history lists the theme publish with the staff name', hist.ok && !!row && /Tester/.test(JSON.stringify(row)), JSON.stringify(row ?? hist.error).slice(0, 160));
  // Publish a second theme, then roll back to the first via history.
  await sa.rpc('saveThemeDraft', { ...draftTheme, brand: '#445566' }, 'x');
  await sa.stepUp();
  await sa.rpc('publishThemeDraft', 'x');
  const second = await pub('/api/shop/theme');
  const first = (await sa.rpc('listSiteHistory', 'theme')).result ?? [];
  const oldest = first[first.length - 1];
  const load = await sa.rpc('loadHistoryIntoDraft', oldest?.id, 'x');
  check(M, '8.24', 'loadHistoryIntoDraft copies the older version into the draft (not live)', load.ok, load.error ?? '');
  const stillSecond = await pub('/api/shop/theme');
  check(M, '8.25', 'Loading history does not change the live theme until published', JSON.stringify(stillSecond.json) === JSON.stringify(second.json) && JSON.stringify(second.json).includes('#445566'), JSON.stringify(stillSecond.json).slice(0, 100));
  await sa.rpc('publishThemeDraft', 'x');
  const rolled = await pub('/api/shop/theme');
  check(M, '8.26', 'After publishing the loaded draft the live theme is rolled back (#112233)', JSON.stringify(rolled.json).includes('#112233'), JSON.stringify(rolled.json).slice(0, 100));

  // ---- Seasonal preset ----
  const th = (await sa.rpc('getTheme')).result?.published ?? {};
  const pr = await sa.rpc('savePreset', { name: 'Diwali E2E', startsAt: now - 1000, endsAt: now + 3600e3, enabled: true, theme: { ...th, brand: '#AA0000' }, blockOrder: null }, 'x');
  check(M, '8.27', 'savePreset (live season with its own colours)', pr.ok, pr.error ?? '');
  const withPreset = await pub('/api/shop/theme');
  check(M, '8.28', 'A live preset overrides the shop theme (brand #AA0000)', JSON.stringify(withPreset.json).includes('#AA0000'), JSON.stringify(withPreset.json).slice(0, 140));
  const off = await sa.rpc('setPresetEnabled', pr.result?.id, false, 'x');
  const noPreset = await pub('/api/shop/theme');
  check(M, '8.29', 'Switching the preset off restores the published theme', off.ok && !JSON.stringify(noPreset.json).includes('#AA0000'), JSON.stringify(noPreset.json).slice(0, 100));

  // ---- Maintenance ----
  const mNoStep = await ctx.staff.operations.rpc('saveMaintenance', { enabled: true, message: 'x' }, 'x');
  check(M, '8.30', 'Operations role cannot switch maintenance (needs content.publish)', mNoStep.status === 403, `${mNoStep.status} ${mNoStep.error ?? ''}`);
  await sa.stepUp();
  const mOn = await sa.rpc('saveMaintenance', { enabled: true, message: 'We are updating the shop' }, 'x');
  check(M, '8.31', 'saveMaintenance on (Super Admin, step-up active)', mOn.ok, mOn.error ?? '');
  const hm = await pub('/api/shop/home');
  const lm = await pub('/api/shop/layout?device=mobile');
  await sleep(600);
  check(M, '8.32', 'Shop home and layout report maintenance.enabled with the message', hm.json?.maintenance?.enabled === true && lm.json?.maintenance?.enabled === true && /updating/.test(JSON.stringify(lm.json?.maintenance)), JSON.stringify(lm.json?.maintenance));
  const cust = await makeCustomer('+919812340099');
  const orderDuring = await placeOrder(cust, [{ productId: 'p-cream', quantity: 1 }]);
  check(M, '8.33', 'Orders are refused during maintenance (server-side switch-off)', orderDuring.status === 503 && /updating the shop/.test(orderDuring.json?.error ?? ''), `order status ${orderDuring.status} ${orderDuring.json?.code ?? ''} ${orderDuring.json?.error ?? ''}`);
  const mOff = await sa.rpc('saveMaintenance', { enabled: false }, 'x');
  await sleep(600);
  const orderAfter = await placeOrder(cust, [{ productId: 'p-cream', quantity: 1 }]);
  check(M, '8.33b', 'Orders are accepted again once maintenance is off', orderAfter.status === 200, `order status ${orderAfter.status}`);
  const lm2 = await pub('/api/shop/layout?device=mobile');
  check(M, '8.34', 'Maintenance off again', mOff.ok && lm2.json?.maintenance?.enabled === false, JSON.stringify(lm2.json?.maintenance));

  // ---- Roles ----
  const supPub = await ctx.staff.support.rpc('publishThemeDraft', 'x');
  check(M, '8.35', 'Support role cannot publish the theme', supPub.status === 403, `${supPub.status}`);
  const supDraft = await ctx.staff.support.rpc('saveThemeDraft', { ...draftTheme, brand: '#010203' }, 'x');
  check(M, '8.36', 'Support role cannot edit a theme draft either (content.edit)', supDraft.status === 403 || !supDraft.ok, `${supDraft.status} ${supDraft.error ?? ''}`);
  await sleep(10);
}
