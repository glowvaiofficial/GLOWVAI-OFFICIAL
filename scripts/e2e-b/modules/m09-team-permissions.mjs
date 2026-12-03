// Module 9: Team and Permissions. (A) sign-in, session, step-up and team rules over the real routes. (B) the MATRIX: every
// one of the 214 rpc methods x the 11 roles, called over HTTP with empty arguments, compared with what
// src/data/authz.ts + src/config/roles.ts say. A call that is not refused for permission counts as ALLOWED (it then fails on
// its own validation, which is fine: only the permission gate is being measured).
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, fs, sleep, ROLE_IDS, http, ADMIN_URL, Staff, makeStaff } from '../lib.mjs';
import { restartAdmin, ADMIN_DIR } from '../infra.mjs';

const M = 'M9 Team and permissions';
const here = path.dirname(fileURLToPath(import.meta.url));
const resultsDir = path.join(here, '..', 'results');

async function authDump() {
  const out = path.join(resultsDir, 'authz.json');
  mkdirSync(resultsDir, { recursive: true });
  const tsx = path.join(ADMIN_DIR, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const r = spawnSync(process.execPath, [tsx, path.join(here, '..', 'dump-authz.mts'), out], { env: { ...process.env, E2E_ADMIN_DIR: ADMIN_DIR, FIREBASE_SERVICE_ACCOUNT_JSON: '' }, encoding: 'utf8' });
  if (r.status !== 0) throw new Error('dump-authz failed: ' + r.stderr);
  return JSON.parse(readFileSync(out, 'utf8'));
}

const denied = (r) => (r.status === 403 && /Not permitted|Permission denied/.test(r.error ?? '')) || /Not permitted:/.test(r.error ?? '');

export async function run(ctx) {
  const A = await authDump();
  await restartAdmin(); // resets the console's in-memory sign-in limiter (20 per 15 min) and call budget
  const staff = ctx.staff;
  const sa = staff.super_admin;

  // ================= Part A: sign-in, sessions, step-up, team rules =================
  const bad = await fetch(ADMIN_URL + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'super_admin@e2e-b.test', password: 'wrong-password-1' }) });
  check(M, '9.01', 'Wrong password is refused (401) with a generic message', bad.status === 401, `${bad.status}`);
  const good = await fetch(ADMIN_URL + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'auditor@e2e-b.test', password: 'E2e-b-Passw0rd!' }) });
  const sc = good.headers.getSetCookie?.().join(' | ') ?? '';
  check(M, '9.02', 'Real sign-in sets an HttpOnly, SameSite=Strict session cookie', good.status === 200 && /gv_staff=/.test(sc) && /HttpOnly/i.test(sc) && /SameSite=Strict/i.test(sc), `${good.status} ${sc.replace(/gv_staff=[^;]+/, 'gv_staff=<token>')}`);
  const none = await http(ADMIN_URL, 'POST', '/api/admin/rpc', { body: { method: 'listVendors', args: [] } });
  check(M, '9.03', 'rpc without a session is refused (401)', none.status === 401, `${none.status}`);
  const forged = await http(ADMIN_URL, 'POST', '/api/admin/rpc', { body: { method: 'listVendors', args: [] }, cookie: 'gv_staff=eyJzdGFmZklkIjoieCJ9.AAAA' });
  check(M, '9.04', 'rpc with a forged session cookie is refused (401)', forged.status === 401, `${forged.status}`);
  const unknown = await sa.rpc('doesNotExist');
  check(M, '9.05', 'Unknown method is refused (404)', unknown.status === 404, `${unknown.status}`);
  const nfb = await sa.rpc('acceptOffer', 'x', 'y', 'z');
  check(M, '9.06', 'acceptOffer / authenticate / confirmPassword cannot be called from the browser (404)', nfb.status === 404, `${nfb.status}`);

  const ids = {};
  for (const r of ROLE_IDS) ids[r] = staff[r].id;
  // Deactivate
  await sa.stepUp();
  const off = await sa.rpc('setStaffActive', ids.engineer, false, 'x');
  const afterOff = await staff.engineer.rpc('listIntegrations');
  check(M, '9.07', 'A deactivated account loses access on its very next call (401)', off.ok && afterOff.status === 401, `deactivate ${off.ok}; next call ${afterOff.status}`);
  await sa.rpc('setStaffActive', ids.engineer, true, 'x');
  // Revoke sessions
  const rev = await sa.rpc('revokeSessions', ids.analyst, 'E2E revoke', 'x');
  await sleep(1100);
  const afterRev = await staff.analyst.rpc('listOrders');
  check(M, '9.08', 'Revoke sessions ends an existing session at once (401)', rev.ok && afterRev.status === 401, `revoke ${rev.ok} ${rev.error ?? ''}; old session ${afterRev.status}`);
  await staff.analyst.forge();
  const reAnalyst = await staff.analyst.rpc('listOrders');
  check(M, '9.09', 'A new sign-in after the revoke works', reAnalyst.ok, `${reAnalyst.status}`);
  // Role rules
  const selfRole = await sa.rpc('assignRole', ids.super_admin, 'support', 'x');
  check(M, '9.10', 'Nobody can change their own role (refused)', !selfRole.ok && /own role/.test(selfRole.error ?? ''), selfRole.error);
  const lastSa = await sa.rpc('setStaffActive', ids.super_admin, false, 'x');
  check(M, '9.11', 'The last active Super Admin cannot be deactivated', !lastSa.ok && /At least one active Super Admin/.test(lastSa.error ?? ''), lastSa.error);
  const noStepRole = await staff.operations.rpc('assignRole', ids.auditor, 'finance', 'x');
  check(M, '9.12', 'Operations Manager cannot assign roles (team.manage)', !noStepRole.ok && (noStepRole.status === 403), `${noStepRole.status} ${noStepRole.code ?? noStepRole.error}`);
  const promote = await sa.rpc('assignRole', ids.auditor, 'operations', 'x');
  const nowOps = await staff.auditor.rpc('addOrderNote', 'GV-NOPE', 'n', 'x');
  check(M, '9.13', 'A role change takes effect on the next call (auditor promoted to operations passes the order.note gate)', promote.ok && !denied(nowOps), `promote ${promote.ok}; call ${nowOps.status} ${nowOps.error}`);
  await sa.rpc('assignRole', ids.auditor, 'auditor', 'x');
  const backAud = await staff.auditor.rpc('addOrderNote', 'GV-NOPE', 'n', 'x');
  check(M, '9.14', 'Demoted back to auditor: the same call is refused again', denied(backAud), `${backAud.status} ${backAud.error}`);
  const invDupName = await sa.rpc('inviteStaff', staff.finance.name, 'new1@e2e-b.test', 'support', 'x', 'LongEnough#12');
  check(M, '9.15', 'Invite refuses a duplicate name (names bind actions)', !invDupName.ok, invDupName.error);
  const invShort = await sa.rpc('inviteStaff', 'New Person', 'new2@e2e-b.test', 'support', 'x', 'short');
  check(M, '9.16', 'Invite needs a first password of 10+ characters', !invShort.ok, invShort.error);
  const inv = await sa.rpc('inviteStaff', 'New Person', 'new3@e2e-b.test', 'support', 'x', 'LongEnough#12');
  const invDoc = (await fs.collection('staff').where('email', '==', 'new3@e2e-b.test').get()).docs[0]?.data();
  check(M, '9.17', 'Invited account is created inactive with a hashed password (no plain text)', inv.ok && invDoc && invDoc.active !== true && !JSON.stringify(invDoc).includes('LongEnough#12') && /^scrypt\$/.test(invDoc.passwordHash ?? ''), `ok=${inv.ok} active=${invDoc?.active} hash=${(invDoc?.passwordHash ?? '').slice(0, 7)}`);
  // Step-up
  const lock = (s) => { delete s.cookies.gv_stepup; };
  lock(sa);
  const coins = await sa.rpc('adjustCoins', 'uid1', 10, 'E2E', 'x');
  check(M, '9.18', 'adjustCoins (money) needs a recent password confirmation', coins.code === 'STEP_UP_REQUIRED', `${coins.status} ${coins.code}`);
  const wrongStep = await sa.post('/api/auth/confirm', { password: 'not-my-password-1' });
  check(M, '9.19', 'Step-up with a wrong password is refused (401)', wrongStep.status === 401, `${wrongStep.status}`);
  const stepFor = {};
  for (const m of [...A.stepUpMethods, 'adjustCoins', 'setStaffActive', 'assignRole', 'inviteStaff', 'revokeSessions', 'updateApprovalRules', 'recheckWalletTopup', 'setDeletionRequestStatus']) {
    if (!A.methods.includes(m)) continue;
    stepFor[m] = (await sa.rpc(m)).code === 'STEP_UP_REQUIRED';
  }
  const stepMissing = Object.entries(stepFor).filter(([m, v]) => !v && m !== 'setDeletionRequestStatus').map(([m]) => m);
  check(M, '9.20', 'Every money / access / publish method listed for step-up demands it', stepMissing.length === 0, `no step-up demanded for: ${stepMissing.join(', ') || 'none'} (setDeletionRequestStatus only for COMPLETED)`);
  const notStepped = ['createOffer', 'updateOffer', 'setOfferEnabled', 'createFlashSale', 'updateFlashSale', 'setFlashSaleEnabled', 'adjustLedger', 'publishHomeDraft', 'publishThemeDraft', 'savePreset', 'loadHistoryIntoDraft', 'sendPayoutBatch'].filter((m) => A.methods.includes(m));
  const noStep = [];
  for (const m of notStepped) { const r = await sa.rpc(m); if (r.code !== 'STEP_UP_REQUIRED') noStep.push(m); }
  check(M, '9.21', 'Money/publish methods WITHOUT a step-up (offers, flash sales, ledger adjust, banner/theme publish, presets)', noStep.length === 0, `callable without password confirmation: ${noStep.join(', ')}`, { gap: true });

  // ================= Part B: the matrix =================
  const methods = A.methods.filter((m) => !A.notFromBrowser.includes(m));
  const isRead = (m) => A.open.includes(m);
  const stepNeeded = (m) => !isRead(m) && A.policy[m] && (A.stepUpActions.includes(A.policy[m]) || A.stepUpMethods.includes(m));
  const expectAllowed = (role, m) => {
    if (isRead(m)) {
      if ((A.readRoleDeny?.[m] ?? []).includes(role)) return false;
      const mods = A.readModules[m] ?? [];
      return mods.includes('*') || mods.some((x) => A.roles[role].modules.includes(x));
    }
    return !!A.policy[m] && A.roles[role].actions.includes(A.policy[m]);
  };

  async function runRole(role) {
    const s = new Staff(staff[role].name, staff[role].email, role, staff[role].password);
    await s.forge();
    const rows = [];
    const call = async (m) => {
      for (let attempt = 0; attempt < 4; attempt++) {
        const r = await s.rpc(m);
        if (r.status === 429 && !/daily database limit/.test(r.error ?? '')) { await sleep(20000); continue; }
        return r;
      }
      return { status: 429, error: 'rate limited' };
    };
    // 1) methods needing a step-up, without one
    for (const m of methods.filter(stepNeeded)) {
      const r = await call(m);
      rows.push({ role, method: m, phase: 'no-stepup', status: r.status, code: r.code ?? null, outcome: r.code === 'STEP_UP_REQUIRED' ? 'STEPUP' : denied(r) ? 'DENIED' : 'ALLOWED', error: (r.error ?? '').slice(0, 90) });
      await sleep(330);
    }
    await s.stepUp();
    // 2) every method, with a step-up where one is needed
    for (const m of methods) {
      const r = await call(m);
      const outcome = r.status === 429 ? 'THROTTLED' : r.code === 'STEP_UP_REQUIRED' ? 'STEPUP' : denied(r) ? 'DENIED' : 'ALLOWED';
      rows.push({ role, method: m, phase: 'main', status: r.status, outcome, expected: expectAllowed(role, m) ? 'ALLOWED' : 'DENIED', error: (r.error ?? '').slice(0, 90) });
      await sleep(330);
    }
    return rows;
  }

  const all = [];
  const batches = [ROLE_IDS.slice(0, 3), ROLE_IDS.slice(3, 6), ROLE_IDS.slice(6, 9), ROLE_IDS.slice(9)];
  for (const batch of batches) {
    await restartAdmin(); // resets the per-instance daily budget (1000 calls) and the in-memory rate limits
    for (const r of ROLE_IDS) { await staff[r].forge(); }
    const parts = await Promise.all(batch.map(runRole));
    parts.forEach((p) => all.push(...p));
    console.log(`  matrix batch done: ${batch.join(', ')}`);
  }
  mkdirSync(resultsDir, { recursive: true });
  writeFileSync(path.join(resultsDir, 'matrix.json'), JSON.stringify(all, null, 1));

  const main = all.filter((r) => r.phase === 'main');
  const mism = main.filter((r) => r.outcome !== 'THROTTLED' && r.outcome !== 'STEPUP' && r.outcome !== r.expected);
  const throttled = main.filter((r) => r.outcome === 'THROTTLED' || r.outcome === 'STEPUP');
  check(M, '9.30', `Matrix executed: ${methods.length} callable methods x ${ROLE_IDS.length} roles = ${main.length} calls`, main.length === methods.length * ROLE_IDS.length, `${main.length} calls, ${throttled.length} inconclusive (throttled or step-up)`);
  check(M, '9.31', 'Server outcome equals the tables (authz.ts + roles.ts) for every method and role', mism.length === 0, mism.length ? mism.slice(0, 8).map((r) => `${r.role}.${r.method} expected ${r.expected} got ${r.outcome}`).join('; ') : 'no mismatch');
  const stepRows = all.filter((r) => r.phase === 'no-stepup');
  const stepBad = stepRows.filter((r) => r.outcome !== 'STEPUP');
  check(M, '9.32', 'Every step-up method returns STEP_UP_REQUIRED to every role before running (even to roles without the permission)', stepBad.length === 0, stepBad.length ? stepBad.slice(0, 6).map((r) => `${r.role}.${r.method}`).join(', ') : `${stepRows.length} calls`);
  const sup = main.filter((r) => r.role === 'super_admin' && r.outcome === 'DENIED');
  check(M, '9.33', 'Super Admin is denied nothing', sup.length === 0, sup.map((r) => r.method).join(', '));
  for (const roleId of ROLE_IDS) {
    const rs = main.filter((r) => r.role === roleId);
    const allowed = rs.filter((r) => r.outcome !== 'DENIED' && r.outcome !== 'THROTTLED').length;
    check(M, `9.4-${roleId}`, `${A.roles[roleId].label}: ${allowed} of ${rs.length} methods pass the permission gate`, true, `${rs.length - allowed} refused`, { info: true });
  }

  // PRD-intent checks (PRD 1 role summaries, 17.4: each employee only the information and controls their role needs)
  const writes = (m) => !isRead(m);
  for (const roleId of ['analyst', 'auditor']) {
    const bad2 = main.filter((r) => r.role === roleId && writes(r.method) && r.outcome === 'ALLOWED' && !/^export\./.test(A.policy[r.method] ?? ''));
    check(M, `9.5-${roleId}`, `${A.roles[roleId].label} (read-only by PRD) can change nothing except log exports`, bad2.length === 0, bad2.map((r) => r.method).join(', ') || 'only export methods');
  }
  // Customer and financial data. listStaff (the staff roster) and listAudit are NOT in this list: the Engineer role is given the
  // audit module on purpose (incident forensics), and that module opens the audit trail and, with it, the roster. They are
  // recorded as an INFO line below so the decision stays visible.
  const sensitive = ['listCustomers', 'searchCustomers', 'getCustomerProfile', 'customerOpsSummary', 'listSettlements', 'listLedger', 'listPayoutBatches', 'listWalletTopups', 'getWallet', 'listReferrals', 'listTickets', 'listOrders', 'listReturns', 'listSubscriptions', 'listDeletionRequests', 'listSkinJobs'];
  const engLeak = main.filter((r) => r.role === 'engineer' && sensitive.includes(r.method) && r.outcome === 'ALLOWED');
  check(M, '9.60', 'Developer / Support Engineer is not meant to see customer or financial data: sensitive reads refused', engLeak.length === 0, engLeak.map((r) => r.method).join(', '));
  const engAudit = main.filter((r) => r.role === 'engineer' && ['listAudit', 'listStaff', 'searchAudit'].includes(r.method) && r.outcome === 'ALLOWED').map((r) => r.method);
  check(M, '9.60b', 'Engineer reads the audit trail and staff roster through the audit module it was given (design, owner may revisit)', true, engAudit.join(', ') || 'none', { info: true });
  // Reads opened only because the role has the Overview module (the 16 methods the audit calls "open to every role").
  const viaOverview = new Set();
  for (const roleId of ROLE_IDS.filter((r) => r !== 'super_admin')) {
    for (const r of main.filter((x) => x.role === roleId && isRead(x.method) && x.outcome === 'ALLOWED')) {
      const mods = A.readModules[r.method] ?? [];
      if (mods.includes('*')) continue;
      const via = mods.filter((x) => A.roles[roleId].modules.includes(x));
      if (via.length > 0 && via.every((x) => x === 'overview')) viaOverview.add(r.method);
    }
  }
  const leakList = [...viaOverview].sort();
  check(M, '9.61', `Read methods that a role reaches ONLY through the Overview module (no module of its own): ${leakList.length}`, leakList.length === 0, leakList.join(', '), { gap: true });
  const star = Object.entries(A.readModules).filter(([, v]) => v.includes('*')).map(([k]) => k);
  check(M, '9.62', 'Read methods open to ANY active staff member (module "*")', star.length === 0, star.join(', '), { gap: true });
  ctx.extra = { ...(ctx.extra ?? {}), matrix: { methods: methods.length, calls: main.length, inconclusive: throttled.length, mismatches: mism.length, viaOverview: leakList, anyStaff: star } };
  // Bring the console back with fresh sessions for the remaining modules.
  await restartAdmin();
  ctx.staff = await makeStaffFresh();
  return;

  async function makeStaffFresh() {
    for (const r of ROLE_IDS) await staff[r].forge();
    return staff;
  }
}
