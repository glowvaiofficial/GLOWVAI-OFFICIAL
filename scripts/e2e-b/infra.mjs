// Starts and stops the local stack: Firestore + Auth emulators, the shop (3241) and the admin console (3242).
// Only the processes started here are stopped, by PID. Usage: node scripts/e2e-b/infra.mjs up|down|status
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, rmSync, mkdirSync, openSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PORTS, PROJECT, childEnv, fakeServiceAccount } from './env.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const SHOP_DIR = path.resolve(here, '..', '..');
export const ADMIN_DIR = process.env.E2E_ADMIN_DIR || path.resolve(SHOP_DIR, '..', 'wt-e2e-b-admin');
const STATE = path.join(here, '.state.json');
const LOGS = path.join(here, 'logs');
const win = process.platform === 'win32';

async function up(url, label, ms = 240000) {
  const t = Date.now();
  while (Date.now() - t < ms) {
    try { const r = await fetch(url, { signal: AbortSignal.timeout(4000) }); if (r.status < 600) return; } catch { /* not yet */ }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`${label} did not start in ${ms / 1000}s (see scripts/e2e-b/logs)`);
}

function launch(name, cmd, args, cwd, env) {
  mkdirSync(LOGS, { recursive: true });
  const out = openSync(path.join(LOGS, `${name}.log`), 'w');
  const q = (a) => (win && /[ ]/.test(a) ? '"' + a + '"' : a);
  const child = spawn(cmd, args.map(q), { cwd, env, detached: true, stdio: ['ignore', out, out], shell: win, windowsHide: true });
  child.unref();
  return child.pid;
}

export async function start() {
  if (!existsSync(path.join(ADMIN_DIR, 'package.json'))) throw new Error(`Admin repo not found at ${ADMIN_DIR} (set E2E_ADMIN_DIR)`);
  const svc = fakeServiceAccount();
  const env = childEnv({ FIREBASE_SERVICE_ACCOUNT_JSON: svc });
  const pids = {};
  // The emulator config is written for this run so the ports can be moved with E2E_*_PORT.
  mkdirSync(LOGS, { recursive: true });
  const fbConfig = path.join(LOGS, 'firebase.run.json');
  writeFileSync(fbConfig, JSON.stringify({ emulators: { firestore: { host: '127.0.0.1', port: PORTS.firestore }, auth: { host: '127.0.0.1', port: PORTS.auth }, ui: { enabled: false }, singleProjectMode: true, hub: { host: '127.0.0.1', port: PORTS.hub }, logging: { host: '127.0.0.1', port: PORTS.logging } } }, null, 2));
  pids.emulators = launch('emulators', 'npx', ['--no-install', 'firebase', 'emulators:start', '--only', 'firestore,auth', '--project', PROJECT, '--config', fbConfig], SHOP_DIR, env);
  writeFileSync(STATE, JSON.stringify(pids));
  await up(`http://127.0.0.1:${PORTS.firestore}/`, 'Firestore emulator');
  await up(`http://127.0.0.1:${PORTS.auth}/`, 'Auth emulator');
  pids.shop = launch('shop', 'npx', ['--no-install', 'next', 'dev', '--webpack', '-p', String(PORTS.shop), '-H', '127.0.0.1'], SHOP_DIR, env);
  pids.admin = launch('admin', 'npx', ['--no-install', 'next', 'dev', '-p', String(PORTS.admin), '-H', '127.0.0.1'], ADMIN_DIR, { ...env, ADMIN_CONSOLE_BASE_PATH: '' });
  writeFileSync(STATE, JSON.stringify(pids));
  return pids;
}

// Restarts only the admin console (the per-instance daily call budget and the in-memory rate limits reset).
function pidOnPort(port) {
  const r = spawnSync(win ? 'netstat' : 'lsof', win ? ['-ano'] : ['-ti', ':' + port], { encoding: 'utf8' });
  const out = (r.stdout || "").split(String.fromCharCode(10));
  if (!win) return Number(out[0]) || null;
  const line = out.find((l) => l.includes('127.0.0.1:' + port + ' ') && l.includes('LISTENING'));
  return line ? Number(line.trim().split(/ +/).pop()) : null;
}

export async function restartAdmin() {
  const pids = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : { admin: pidOnPort(PORTS.admin), shop: pidOnPort(PORTS.shop), emulators: pidOnPort(PORTS.firestore), auth: pidOnPort(PORTS.auth) };
  if (win) spawnSync('taskkill', ['/PID', String(pids.admin), '/T', '/F'], { stdio: 'ignore' });
  else try { process.kill(-pids.admin); } catch { /* gone */ }
  const env = childEnv({ FIREBASE_SERVICE_ACCOUNT_JSON: fakeServiceAccount(), ADMIN_CONSOLE_BASE_PATH: '' });
  pids.admin = launch('admin', 'npx', ['--no-install', 'next', 'dev', '-p', String(PORTS.admin), '-H', '127.0.0.1'], ADMIN_DIR, env);
  writeFileSync(STATE, JSON.stringify(pids));
  await new Promise((r) => setTimeout(r, 3000));
  await up(`http://127.0.0.1:${PORTS.admin}/api/admin/health`, 'admin', 300000);
}

export function stop() {
  if (!existsSync(STATE)) return;
  const pids = JSON.parse(readFileSync(STATE, 'utf8'));
  for (const pid of Object.values(pids)) {
    if (win) spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
    else try { process.kill(-pid); } catch { /* gone */ }
  }
  rmSync(STATE, { force: true });
}

export async function waitReady() {
  await up(`http://127.0.0.1:${PORTS.shop}/api/shop/config`, 'shop', 300000);
  await up(`http://127.0.0.1:${PORTS.admin}/api/admin/health`, 'admin', 300000);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cmd = process.argv[2];
  if (cmd === 'up') { console.log(await start()); await waitReady(); console.log('stack ready'); }
  else if (cmd === 'down') { stop(); console.log('stopped'); }
  else console.log(existsSync(STATE) ? readFileSync(STATE, 'utf8') : 'not running');
}
