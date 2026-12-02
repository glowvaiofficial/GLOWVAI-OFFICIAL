// One command: node scripts/e2e-b/run.mjs [--only m01,m02] [--keep] [--no-reset]
// Starts the emulators + shop (3241) + admin (3242) if they are not already up, resets the emulator data, creates one staff
// member per role, runs the modules in order and writes scripts/e2e-b/results/results.json and a Markdown table.
import { readdirSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { start, stop, waitReady } from './infra.mjs';
import { check, clearAll, makeStaff, results, saveResults } from './lib.mjs';
import { PORTS } from './env.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const only = (args.find((a) => a.startsWith('--only='))?.split('=')[1] ?? args[args.indexOf('--only') + 1 ?? 0] ?? '').split(',').filter((s) => s && !s.startsWith('--'));
const keep = args.includes('--keep');
const reset = !args.includes('--no-reset');

const listening = (port) => new Promise((resolve) => { const c = net.createConnection({ port, host: '127.0.0.1' }); c.once('connect', () => { c.destroy(); resolve(true); }); c.once('error', () => resolve(false)); setTimeout(() => { c.destroy(); resolve(false); }, 2000); });

const alreadyUp = (await listening(PORTS.shop)) && (await listening(PORTS.admin)) && (await listening(PORTS.firestore));
let started = false;
if (!alreadyUp) { console.log('Starting stack ...'); await start(); await waitReady(); started = true; }

try {
  if (reset) await clearAll();
  const staff = await makeStaff();
  const ctx = { staff };
  const files = readdirSync(path.join(here, 'modules')).filter((f) => /^m\d+.*\.mjs$/.test(f)).sort().filter((f) => !only.length || only.some((o) => f.startsWith(o)));
  for (const f of files) {
    console.log(`\n=== ${f} ===`);
    const mod = await import(pathToFileURL(path.join(here, 'modules', f)).href);
    try { await mod.run(ctx); } catch (err) { check(f, `${f}.crash`, 'module crashed', false, String(err?.stack ?? err).slice(0, 500)); }
  }
  saveResults();
  const counts = results.reduce((a, r) => ({ ...a, [r.status]: (a[r.status] ?? 0) + 1 }), {});
  console.log('\nSummary', counts);
  writeFileSync(path.join(here, 'results', 'ctx.json'), JSON.stringify({ timings: ctx.timings ?? {}, extra: ctx.extra ?? {} }, null, 2));
} finally {
  if (started && !keep) stop();
}
process.exit(0);
