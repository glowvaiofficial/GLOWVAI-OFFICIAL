// Stops the processes this harness started (recorded in .pids by start-servers.mjs / run.mjs), plus whatever is still
// listening on the harness's own ports 3231 and 3232 (never any other node process).
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ADMIN_PORT, SHOP_DIR, SHOP_PORT } from "./lib/env.mjs";

const pidFile = path.join(SHOP_DIR, "scripts", "e2e", ".pids");
const pids = new Set();
try {
  for (const p of JSON.parse(fs.readFileSync(pidFile, "utf8"))) pids.add(p.pid);
} catch {}
function listeningOn(port) {
  try {
    const out = execSync(`netstat -ano -p tcp`, { encoding: "utf8" });
    return out.split("\n").filter((l) => l.includes(`:${port} `) && l.includes("LISTENING")).map((l) => Number(l.trim().split(/\s+/).pop()));
  } catch {
    return [];
  }
}
for (const port of [SHOP_PORT, ADMIN_PORT]) for (const p of listeningOn(port)) pids.add(p);
for (const pid of pids) {
  if (!pid) continue;
  try {
    execSync(`taskkill /PID ${pid} /T /F`, { stdio: "ignore" });
    console.log("stopped", pid);
  } catch {}
}
try {
  fs.unlinkSync(pidFile);
} catch {}
