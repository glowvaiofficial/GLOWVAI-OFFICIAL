import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { closedShopTarget, isStaffPreview } from "../../lib/shop/webShopClosed";
import { verifyHomePreviewToken } from "../../lib/shop/previewToken";
import { footerLinks, navLinks } from "../../config/nav";

const root = process.cwd();
const closed = createRequire(join(root, "package.json"))("./config/closed-pages.js") as {
  TO_APP: string[]; TO_HOME: string[]; OPEN: string[]; BY_MIDDLEWARE: string[];
  closedPageRedirects: { source: string; destination: string; permanent: boolean }[];
};
const read = (p: string) => readFileSync(join(root, p), "utf8");

describe("the website is open where it should be", () => {
  test("every folder in app/ is listed once, open or closed", () => {
    const folders = readdirSync(join(root, "app"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
    assert.deepEqual([...closed.TO_APP, ...closed.TO_HOME, ...closed.OPEN, ...closed.BY_MIDDLEWARE].sort(), folders);
  });

  test("closed pages redirect for now, with everything under them", () => {
    assert.equal(closed.closedPageRedirects.length, closed.TO_APP.length + closed.TO_HOME.length + 2);
    assert.ok(closed.closedPageRedirects.every((r) => r.permanent === false && ["/", "/get-app"].includes(r.destination)));
    assert.match(read("next.config.js"), /\.\.\.closedPageRedirects/);
    assert.match(read("middleware.ts"), /matcher: \["\/shop\/:path\*"/);
  });

  test("the pages the law, Google Play and the apps need stay open", () => {
    for (const p of ["privacy", "terms", "returns", "grievance", "delete-account", "contact", "help", "admin2006", "api"]) assert.ok(closed.OPEN.includes(p), p);
  });

  test("the public pages and the menus link to open pages only", () => {
    const files = ["components/home", "components/layout", "components/art", "components/pages", "app/how-it-works", "app/refund-program", "app/refund-policy", "app/partners", "app/investors", "app/about", "app/contact", "app/delivery", "app/help"].flatMap((d) => readdirSync(join(root, d)).filter((f) => f.endsWith(".tsx")).map((f) => `${d}/${f}`));
    const hrefs = [...files, "app/page.tsx", "app/not-found.tsx", "app/global-error.tsx"].flatMap((f) => [...read(f).matchAll(/href[=:]\s*\{?["'`]\/([a-z0-9-]*)/g)].map((m) => ({ f, page: m[1] })));
    const menus = [...navLinks, ...Object.values(footerLinks).flat()].map((l) => ({ f: "config/nav.ts", page: l.href.slice(1).split(/[/?#]/)[0] }));
    for (const { f, page } of [...hrefs, ...menus]) assert.ok(page === "" || closed.OPEN.includes(page), `${f} links to /${page}`);
  });
});

describe("links to the closed web shop", () => {
  const to = (q: string) => closedShopTarget(new URLSearchParams(q));
  const token = "a".repeat(43);

  test("go to the app page, the shared product or the shared tracking view", () => {
    assert.equal(to(""), "/get-app");
    assert.equal(to("screen=auth-login"), "/get-app");
    assert.equal(to("product=abc-123"), "/product/abc-123");
    assert.equal(to("product=abc-123&src=share"), "/get-app");
    assert.equal(to("ref=ABCD2345"), "/get-app?ref=ABCD2345");
    assert.equal(to(`track=GV-261224-F24B2C&k=${token}`), `/track?track=GV-261224-F24B2C&k=${token}`);
  });

  test("never carry unsafe values on", () => {
    assert.equal(to("ref=//evil.example"), "/get-app");
    assert.equal(to("product=../x"), "/get-app");
    assert.equal(to("track=../../x&k=1"), "/get-app");
  });
});

describe("staff preview links", () => {
  const secret = "s".repeat(40);
  const now = 1_800_000_000_000;
  const mint = (payload: object, key = secret) => {
    const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
    return `${body}.${createHmac("sha256", key).update(body).digest("base64url")}`;
  };

  test("the middleware check agrees with the server check", async () => {
    const good = mint({ exp: now + 1000, scope: "home-preview" });
    const cases: [string | null, string | undefined, boolean][] = [
      [good, secret, true],
      [mint({ exp: now - 1, scope: "home-preview" }), secret, false],
      [mint({ exp: now + 1000, scope: "other" }), secret, false],
      [mint({ exp: now + 1000, scope: "home-preview" }, "x".repeat(40)), secret, false],
      [good, undefined, false],
      [good, "short", false],
      ["1", secret, false],
      ["a.b", secret, false],
      [null, secret, false],
    ];
    for (const [token, key, expected] of cases) {
      assert.equal(await isStaffPreview(token, now, key), expected, String(token));
      assert.equal(verifyHomePreviewToken(token, now, key), expected, String(token));
    }
  });
});

describe("links that open the app", () => {
  test("assetlinks.json names the Play app, with full SHA-256 fingerprints", () => {
    const list = JSON.parse(read("public/.well-known/assetlinks.json")) as { target: { package_name: string; sha256_cert_fingerprints: string[] } }[];
    assert.deepEqual(list.map((e) => e.target.package_name), ["com.glowvai.app", "com.glowvai.app.v2"]);
    for (const e of list) for (const f of e.target.sha256_cert_fingerprints) assert.match(f, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  });
});
