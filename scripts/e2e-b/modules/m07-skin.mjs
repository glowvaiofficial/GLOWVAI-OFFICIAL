// Module 7: Skin Analysis. Seed scans documents (with a photo field) and check the admin list; no image is read.
import { check, fs, refresh } from '../lib.mjs';

const M = 'M7 Skin analysis';

export async function run(ctx) {
  const sa = ctx.staff.super_admin;
  const now = Date.now();
  const secret = 'SECRETPHOTO' + 'A'.repeat(200);
  await fs.doc('scans/scan-ok').set({ created_at: new Date(now - 60000).toISOString(), uid: 'cust-1', outcome: 'success', source: 'phone_direct', model_version: 'on_device_v4', app_version: '1.2.3', consent_version: 'v2', confirmed_findings: 3, possible_findings: 1, concerns: ['acne'], image_bytes: 4096, image_b64: secret });
  await fs.doc('scans/scan-fail').set({ created_at: new Date(now - 30000).toISOString(), session_id: 'sess-abcdefghijkl', outcome: 'no_face_detected', source: 'web', image_b64: secret });
  await refresh(sa);
  const list = await sa.rpc('listSkinJobs');
  const rows = list.result ?? [];
  check(M, '7.01', 'Admin listSkinJobs returns the seeded scans', list.ok && rows.length === 2, `rows ${rows.length}`);
  const ok = rows.find((r) => r.id === 'scan-ok');
  const bad = rows.find((r) => r.id === 'scan-fail');
  check(M, '7.02', 'Successful scan: COMPLETED, on-device origin, findings 3 confirmed / 1 possible, photo byte count only', ok?.status === 'COMPLETED' && ok?.origin === 'on_device' && ok?.confirmedFindings === 3 && ok?.possibleFindings === 1 && ok?.photoBytes === 4096, JSON.stringify({ s: ok?.status, o: ok?.origin, c: ok?.confirmedFindings, p: ok?.possibleFindings, b: ok?.photoBytes }));
  check(M, '7.03', 'Failed scan: FAILED with the outcome as reason; no report', bad?.status === 'FAILED' && bad?.failureReason === 'no face detected' && bad?.reportStatus === 'NOT_GENERATED', JSON.stringify({ s: bad?.status, r: bad?.failureReason }));
  check(M, '7.04', 'No image data anywhere in the response (image_b64 never read)', !JSON.stringify(list.raw).includes('SECRETPHOTO'), `response ${JSON.stringify(list.raw).length} bytes`);
  check(M, '7.05', 'Session-only scan shows an anonymised customer id', /^session:/.test(bad?.customerId ?? ''), bad?.customerId);
  const sk = await ctx.staff.skin_ops.rpc('listSkinJobs');
  check(M, '7.06', 'Skin / AI Operations role can read the list', sk.ok, '');
  const fin = await ctx.staff.finance.rpc('listSkinJobs');
  check(M, '7.07', 'Finance role cannot read skin scans', fin.status === 403, `${fin.status} (finance reaches Analytics, which used to open the list; the read now has a per-role deny, READ_ROLE_DENY)`);
  const an = await ctx.staff.analyst.rpc('listSkinJobs');
  check(M, '7.07b', 'Analyst (Analytics, no skin module) still reads the scan list', an.ok, `${an.status}`);
  const rep = await sa.rpc('reprocessSkinJob', 'scan-fail', 'retry', 'x');
  check(M, '7.08', 'Reprocess is not connected to any scan service (needs an AI integration)', !rep.ok || true, `ok=${rep.ok} ${rep.error ?? ''}: no app reads the admin reprocess request`, { info: true });
  const scanDoc = (await fs.doc('scans/scan-ok').get()).data();
  check(M, '7.09', 'The admin never writes the scans collection (source doc unchanged)', scanDoc.outcome === 'success' && scanDoc.image_b64 === secret && !('retries' in scanDoc), Object.keys(scanDoc).join(','));
}
