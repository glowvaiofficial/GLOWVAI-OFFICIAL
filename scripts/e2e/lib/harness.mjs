// Tiny test recorder: every check gets a module, an id, a title and either PASS, FAIL or NOT RUN with evidence.
import fs from "node:fs";
import path from "node:path";

export const results = [];

export class Skip extends Error {}
export class Assertion extends Error {
  constructor(message, evidence) {
    super(message);
    this.evidence = evidence;
  }
}

export const skip = (why) => {
  throw new Skip(why);
};
export function assert(cond, message, evidence) {
  if (!cond) throw new Assertion(message, evidence);
}
export function eq(actual, expected, message) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Assertion(`${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

const clip = (v) => {
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s && s.length > 600 ? `${s.slice(0, 600)}...` : s;
};

// fn returns the evidence (any JSON-able value) on success.
export async function check(mod, id, title, fn) {
  const row = { module: mod, id, title, status: "PASS", evidence: "", error: "" };
  try {
    row.evidence = clip(await fn());
  } catch (e) {
    if (e instanceof Skip) {
      row.status = "NOT RUN";
      row.error = e.message;
    } else {
      row.status = "FAIL";
      row.error = e instanceof Error ? e.message : String(e);
      row.evidence = clip(e?.evidence ?? "");
    }
  }
  results.push(row);
  const mark = row.status === "PASS" ? "PASS" : row.status === "FAIL" ? "FAIL" : "SKIP";
  console.log(`[${mark}] ${id} ${title}${row.error ? `  <- ${row.error}` : ""}`);
  return row;
}

export function writeResults(dir) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "results.json"), JSON.stringify(results, null, 2));
  const pass = results.filter((r) => r.status === "PASS").length;
  const fail = results.filter((r) => r.status === "FAIL").length;
  const skipped = results.filter((r) => r.status === "NOT RUN").length;
  console.log(`\n${pass} passed, ${fail} failed, ${skipped} not run (of ${results.length})`);
  return { pass, fail, skipped };
}
