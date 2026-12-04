// A dead button fails the build. Scans every vendor website source file for links and click handlers:
// - every static href / router.push / router.replace target must be a real page (route table vs files on disk)
// - no empty handlers, "#" links, TODO markers or no-op functions
// - every <button> and <Button> does something: onClick, submit, or it is only passing props on
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../..");
const APP = path.join(ROOT, "app");

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

/** Route patterns from page.tsx files, with (groups) removed and [param] kept as a wildcard segment. */
function routeTable(): string[] {
  return walk(APP)
    .filter((f) => /[\\/]page\.(tsx|ts)$/.test(f))
    .map((f) => path.relative(APP, path.dirname(f)).split(path.sep).filter((s) => !/^\(.*\)$/.test(s)).join("/"))
    .map((r) => "/" + r);
}

const ROUTES = routeTable();

function matchesRoute(target: string): boolean {
  const clean = target.split("#")[0].split("?")[0].replace(/\/$/, "") || "/";
  const segs = clean.split("/");
  return ROUTES.some((r) => {
    const rs = r.split("/");
    if (rs.length !== segs.length) return false;
    return rs.every((s, i) => (s.startsWith("[") ? segs[i] !== "" : s === segs[i]));
  });
}

const FILES = [...walk(path.join(APP, "vendor")), ...walk(path.join(ROOT, "components", "vendor-web"))].filter((f) => /\.tsx$/.test(f));

const LIB_FILES = walk(path.join(ROOT, "lib", "vendor-web")).filter((f) => /\.ts$/.test(f));

const read = (f: string) => fs.readFileSync(f, "utf8");
const rel = (f: string) => path.relative(ROOT, f).replace(/\\/g, "/");

/** Static internal targets in a file: href="/x", href={"/x"}, push("/x"), replace("/x"), and template literals with ${...} -> "x". */
function targets(src: string): string[] {
  const found: string[] = [];
  const re = /(?:href=|href:|router\.(?:push|replace)\()\s*\{?\s*[`"'](\/[^`"']*)[`"']/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) found.push(m[1].replace(/\$\{[^}]*\}/g, "x"));
  return found;
}

/** The text of each opening tag with this name, braces balanced (so `=>` and `>` inside {} do not end it). */
function openingTags(src: string, name: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`<${name}(?=[\\s/>])`, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    let i = m.index + m[0].length;
    let depth = 0;
    let quote: string | null = null;
    for (; i < src.length; i++) {
      const c = src[i];
      if (quote) {
        if (c === quote && src[i - 1] !== "\\") quote = null;
        continue;
      }
      if (depth === 0 && (c === '"' || c === "'")) quote = c;
      else if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (c === ">" && depth === 0 && src[i - 1] !== "=") break;
    }
    out.push(src.slice(m.index, i + 1));
  }
  return out;
}

describe("vendor website: every link goes somewhere", () => {
  test("the route table is read from disk", () => {
    assert.ok(ROUTES.includes("/vendor/home"));
    assert.ok(ROUTES.includes("/vendor/orders/[orderId]/pack"));
    assert.ok(FILES.length > 30);
  });

  test("every static href and router.push/replace target is an existing page", () => {
    const bad: string[] = [];
    for (const f of FILES) {
      for (const t of targets(read(f))) {
        if (!matchesRoute(t)) bad.push(`${rel(f)} -> ${t}`);
      }
    }
    assert.deepEqual(bad, []);
  });

  test("every href in the vendor lib (nav, later cards, routing) is an existing page", () => {
    const bad: string[] = [];
    for (const f of LIB_FILES) {
      for (const t of targets(read(f))) {
        if (!matchesRoute(t)) bad.push(`${rel(f)} -> ${t}`);
      }
    }
    assert.deepEqual(bad, []);
  });

  test("no link is empty or '#'", () => {
    const bad: string[] = [];
    for (const f of FILES) {
      const src = read(f);
      if (/href=\{?\s*["'`](#|)["'`]/.test(src)) bad.push(rel(f));
    }
    assert.deepEqual(bad, []);
  });
});

describe("vendor website: no dead handlers", () => {
  test("no empty handlers, no-op functions or TODO markers", () => {
    const patterns: [string, RegExp][] = [
      ["empty arrow handler", /on[A-Z]\w*=\{\s*\(\s*\)\s*=>\s*\{\s*\}\s*\}/],
      ["undefined handler", /on[A-Z]\w*=\{\s*undefined\s*\}/],
      ["noop", /\bnoop\b/],
      ["TODO", /\b(TODO|FIXME|XXX)\b/],
      ["console.log handler", /on[A-Z]\w*=\{\s*\(\s*\)\s*=>\s*console\./],
      ["javascript: link", /javascript:/],
    ];
    const bad: string[] = [];
    for (const f of FILES) {
      const src = read(f);
      for (const [label, re] of patterns) if (re.test(src)) bad.push(`${rel(f)}: ${label}`);
    }
    assert.deepEqual(bad, []);
  });

  test("every <button> and <Button> has a click handler, is a submit button, or passes props through", () => {
    const bad: string[] = [];
    for (const f of FILES) {
      const src = read(f);
      for (const name of ["button", "Button"]) {
        for (const tag of openingTags(src, name)) {
          const ok = /\bonClick=/.test(tag) || /type=["']submit["']/.test(tag) || /\{\.\.\./.test(tag) || /type=\{/.test(tag);
          if (!ok) bad.push(`${rel(f)}: ${tag.replace(/\s+/g, " ").slice(0, 90)}`);
        }
      }
    }
    assert.deepEqual(bad, []);
  });

  test("every <form> has a submit handler", () => {
    const bad: string[] = [];
    for (const f of FILES) {
      for (const tag of openingTags(read(f), "form")) {
        if (!/\bonSubmit=/.test(tag) && !/\baction=/.test(tag)) bad.push(`${rel(f)}: ${tag.slice(0, 60)}`);
      }
    }
    assert.deepEqual(bad, []);
  });

  test("handlers named in onClick={name} exist in the same file", () => {
    const bad: string[] = [];
    for (const f of FILES) {
      const src = read(f);
      const re = /onClick=\{\s*([A-Za-z_]\w*)\s*\}/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(src))) {
        const n = m[1];
        const declared = new RegExp(`(?:function\\s+${n}\\b|(?:const|let)\\s+${n}\\b|\\b${n}\\s*[,}:]|\\{[^}]*\\b${n}\\b[^}]*\\}\\s*(?::|=))`).test(src.replace(m[0], ""));
        if (!declared) bad.push(`${rel(f)}: onClick={${n}}`);
      }
    }
    assert.deepEqual(bad, []);
  });
});
