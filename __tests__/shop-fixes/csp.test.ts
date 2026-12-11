import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

// next.config.js is CommonJS; load it the same way Next does.
const require = createRequire(import.meta.url);
const nextConfig = require("../../next.config.js") as { headers: () => Promise<Array<{ source: string; headers: Array<{ key: string; value: string }> }>> };

async function policyFor(match: (source: string) => boolean): Promise<string> {
  const rules = await nextConfig.headers();
  const rule = rules.find((r) => match(r.source) && r.headers.some((h) => h.key === "Content-Security-Policy"));
  assert.ok(rule, "a CSP rule exists for this path");
  return rule.headers.find((h) => h.key === "Content-Security-Policy")!.value;
}

const connectSources = (policy: string): string[] => {
  const directive = policy.split(";").map((d) => d.trim()).find((d) => d.startsWith("connect-src "));
  assert.ok(directive, "connect-src is present");
  return directive.split(/\s+/).slice(1);
};

// The site-wide policy (every page except /shop and the portals). Home is served under it, and client-side links to /shop keep it.
const SITE_WIDE = (source: string) => source.includes("portal") && source.includes("shop");
const REQUIRED_SITE_CONNECT = [
  "https://firestore.googleapis.com",
  "wss://firestore.googleapis.com",
  "https://identitytoolkit.googleapis.com",
  "https://securetoken.googleapis.com",
];

describe("CSP connect-src for the Firebase hosts the shop calls", () => {
  test("the site-wide policy lists each Firebase host the shop reads or signs in with", async () => {
    const sources = connectSources(await policyFor(SITE_WIDE));
    for (const host of REQUIRED_SITE_CONNECT) {
      assert.ok(sources.includes(host), `connect-src must include ${host}`);
    }
  });

  test("the site-wide connect-src has no wildcard that matches every host", async () => {
    const sources = connectSources(await policyFor(SITE_WIDE));
    for (const bad of ["*", "https:", "wss:", "http:", "ws:"]) {
      assert.ok(!sources.includes(bad), `connect-src must not contain the bare source ${bad}`);
    }
  });

  test("the Firebase hosts added to the site-wide policy are exact hosts, not wildcards", async () => {
    const sources = connectSources(await policyFor(SITE_WIDE));
    for (const host of REQUIRED_SITE_CONNECT) {
      assert.ok(!host.includes("*"), `${host} is written as an exact host`);
      assert.ok(sources.includes(host));
    }
  });

  test("the /shop policy keeps the Firebase hosts it already needs", async () => {
    const sources = connectSources(await policyFor((source) => source === "/shop"));
    for (const host of ["https://identitytoolkit.googleapis.com", "https://securetoken.googleapis.com", "https://*.googleapis.com"]) {
      assert.ok(sources.includes(host), `shop connect-src keeps ${host}`);
    }
  });
});

const directiveSources = (policy: string, name: string): string[] => {
  const directive = policy.split(";").map((d) => d.trim()).find((d) => d.startsWith(`${name} `));
  assert.ok(directive, `${name} is present`);
  return directive.split(/\s+/).slice(1);
};

describe("CSP for the maps (Google Maps only)", () => {
  const withKey = async (match: (s: string) => boolean) => {
    const saved = process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY;
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY = "AIzaSyD-test_key_1234567890abcdef";
    try {
      delete require.cache[require.resolve("../../next.config.js")];
      const fresh = require("../../next.config.js") as typeof nextConfig;
      const rules = await fresh.headers();
      return rules.find((r) => match(r.source) && r.headers.some((h) => h.key === "Content-Security-Policy"))!.headers.find((h) => h.key === "Content-Security-Policy")!.value;
    } finally {
      if (saved === undefined) delete process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY;
      else process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY = saved;
      delete require.cache[require.resolve("../../next.config.js")];
    }
  };

  for (const [label, match] of [["/shop", (s: string) => s === "/shop"], ["site-wide", SITE_WIDE]] as const) {
    test(`${label}: no OpenStreetMap, Nominatim or other geocoder host`, async () => {
      const policy = await policyFor(match);
      for (const bad of ["openstreetmap", "nominatim", "bigdatacloud", "mapbox", "maptiler"]) assert.ok(!policy.includes(bad), `policy must not mention ${bad}`);
    });
  }

  test("/shop with a browser key: Google Maps hosts for the script, tiles and requests", async () => {
    const policy = await withKey((s) => s === "/shop");
    assert.ok(directiveSources(policy, "script-src").includes("https://maps.googleapis.com"));
    assert.ok(directiveSources(policy, "img-src").includes("https://maps.gstatic.com"));
    assert.ok(directiveSources(policy, "img-src").includes("https://maps.googleapis.com"));
    assert.ok(directiveSources(policy, "connect-src").includes("https://maps.googleapis.com"));
    for (const bad of ["*", "https:", "http:"]) assert.ok(!directiveSources(policy, "img-src").includes(bad), `img-src must not contain ${bad}`);
  });

  test("the site-wide policy never gets map hosts", async () => {
    const policy = await withKey(SITE_WIDE);
    assert.ok(!directiveSources(policy, "script-src").includes("https://maps.googleapis.com"));
  });
});
