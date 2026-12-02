// Starts the shop (port 3231) and the admin (port 3232) dev servers against the local emulators. Writes PIDs to
// scripts/e2e/.pids so stop.mjs can end exactly these processes (never "all node").
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ADMIN_DIR, ADMIN_PORT, SHOP_DIR, SHOP_PORT, adminEnv, assertLocalOnly, fakeServiceAccount, shopEnv } from "./lib/env.mjs";

assertLocalOnly();
const sa = fakeServiceAccount();
const logDir = path.join(SHOP_DIR, "scripts", "e2e", ".logs");
fs.mkdirSync(logDir, { recursive: true });
const pids = [];
function start(name, cwd, args, env) {
  const out = fs.openSync(path.join(logDir, `${name}.log`), "w");
  const child = spawn(process.platform === "win32" ? "npx.cmd" : "npx", args, { cwd, env, stdio: ["ignore", out, out], detached: true, windowsHide: true, shell: process.platform === "win32" });
  pids.push({ name, pid: child.pid });
  child.unref();
}
start("shop", SHOP_DIR, ["next", "dev", "--webpack", "-p", String(SHOP_PORT)], shopEnv(sa));
start("admin", ADMIN_DIR, ["next", "dev", "-p", String(ADMIN_PORT)], adminEnv(sa));
fs.writeFileSync(path.join(SHOP_DIR, "scripts", "e2e", ".pids"), JSON.stringify(pids));
console.log("started", pids);
