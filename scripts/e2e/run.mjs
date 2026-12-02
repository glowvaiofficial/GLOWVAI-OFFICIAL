// One command: node scripts/e2e/run.mjs   (from the shop repo root)
//   --only m01,m04   run only these check files
//   --no-start       assume the emulators and both servers are already running
//   --keep           leave the servers and emulators running afterwards
// It starts the Firebase emulators (Firestore 8081, Auth 9099, project demo-glowvai-e2e-a), the shop on 3231 and the admin
// on 3232 (both against the emulators only), resets the emulator data, seeds staff, runs every check and writes
// scripts/e2e/.results/results.json and results.md.
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ADMIN_DIR, ADMIN_PORT, AUTH_HOST, AUTH_PORT, FS_HOST, FS_PORT, PROJECT, SHOP_DIR, SHOP_PORT, adminEnv, assertLocalOnly, baseEnv, fakeServiceAccount, shopEnv } from "./lib/env.mjs";

assertLocalOnly();
const args = process.argv.slice(2);
const only = (args.find((a) => a === "--only") ? args[args.indexOf("--only") + 1] : "").split(",").filter(Boolean);
const noStart = args.includes("--no-start");
const keep = args.includes("--keep");
const here = path.join(SHOP_DIR, "scripts", "e2e");
const logDir = path.join(here, ".logs");
fs.mkdirSync(logDir, { recursive: true });

const up = (port) =>
  new Promise((resolve) => {
    const s = net.connect(port, "127.0.0.1");
    s.on("connect", () => (s.destroy(), resolve(true)));
    s.on("error", () => resolve(false));
  });
async function waitFor(port, label, ms = 180000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await up(port)) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`${label} did not start on ${port}`);
}
const started = [];
function launch(name, cwd, cmdArgs, env) {
  const out = fs.openSync(path.join(logDir, `${name}.log`), "w");
  const child = spawn(process.platform === "win32" ? "npx.cmd" : "npx", cmdArgs, { cwd, env, stdio: ["ignore", out, out], detached: true, windowsHide: true, shell: process.platform === "win32" });
  child.unref();
  started.push({ name, pid: child.pid });
  fs.writeFileSync(path.join(here, ".pids"), JSON.stringify(started));
}

if (!noStart) {
  const sa = fakeServiceAccount();
  const fbConfig = path.join(logDir, "firebase.generated.json");
  fs.writeFileSync(fbConfig, JSON.stringify({ emulators: { firestore: { host: "127.0.0.1", port: FS_PORT }, auth: { host: "127.0.0.1", port: AUTH_PORT }, ui: { enabled: false }, singleProjectMode: true } }));
  if (!(await up(FS_PORT))) launch("emulators", SHOP_DIR, ["firebase", "emulators:start", "--config", "scripts/e2e/.logs/firebase.generated.json", "--only", "firestore,auth", "--project", PROJECT], baseEnv());
  if (!(await up(SHOP_PORT))) launch("shop", SHOP_DIR, ["next", "dev", "--webpack", "-p", String(SHOP_PORT)], shopEnv(sa));
  if (!(await up(ADMIN_PORT))) launch("admin", ADMIN_DIR, ["next", "dev", "-p", String(ADMIN_PORT)], adminEnv(sa));
  await waitFor(FS_PORT, "Firestore emulator");
  await waitFor(AUTH_PORT, "Auth emulator");
  await waitFor(SHOP_PORT, "shop");
  await waitFor(ADMIN_PORT, "admin");
}
process.env.FIRESTORE_EMULATOR_HOST = FS_HOST;
process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_HOST;
delete process.env.GOOGLE_APPLICATION_CREDENTIALS;

const { clearEmulators, shop } = await import("./lib/clients.mjs");
const { seedStaff, adminAs, addProductViaAdmin } = await import("./lib/seed.mjs");
const { results, writeResults } = await import("./lib/harness.mjs");

// Warm both servers (the first request compiles each route in dev mode).
await shop("GET", "/api/shop/config");
await clearEmulators();
await seedStaff();

const ctx = { admins: {} };
for (const [k, email] of [["super", "super@e2e.test"], ["support", "support@e2e.test"], ["finance", "finance@e2e.test"], ["auditor", "auditor@e2e.test"], ["ops", "ops@e2e.test"]]) ctx.admins[k] = await adminAs(email);
ctx.productId = await addProductViaAdmin(ctx.admins.super);

const files = fs.readdirSync(path.join(here, "checks")).filter((f) => f.endsWith(".mjs")).sort();
for (const f of files) {
  if (only.length && !only.some((o) => f.startsWith(o))) continue;
  console.log(`\n=== ${f}`);
  const mod = await import(pathToFileURL(path.join(here, "checks", f)).href);
  try {
    await mod.run(ctx);
  } catch (e) {
    console.log(`[ERROR] ${f} crashed: ${e.stack || e}`);
    results.push({ module: f, id: f, title: "check file crashed", status: "FAIL", evidence: "", error: String(e.message || e) });
  }
}

const { pass, fail, skipped } = writeResults(path.join(here, ".results"));
let md = "| Module | Check | Title | Result | Evidence / reason |\n|---|---|---|---|---|\n";
for (const r of results) md += `| ${r.module} | ${r.id} | ${r.title.replace(/\|/g, "/")} | ${r.status} | ${(r.error || r.evidence || "").replace(/\|/g, "/").replace(/\n/g, " ").slice(0, 300)} |\n`;
fs.writeFileSync(path.join(here, ".results", "results.md"), md);

if (!keep && !noStart) {
  await import("./stop.mjs");
  // The emulators were started by this run only when they were not already up.
  for (const s of started.filter((x) => x.name === "emulators")) {
    try {
      (await import("node:child_process")).execSync(`taskkill /PID ${s.pid} /T /F`, { stdio: "ignore" });
    } catch {}
  }
}
process.exit(fail > 0 ? 1 : 0);
