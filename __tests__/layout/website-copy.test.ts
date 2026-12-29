import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { checkEnquiry } from "../../lib/enquiry/rules";
import { MAIN_CTA } from "../../config/app";
import { siteConfig } from "../../config/site";

const root = process.cwd();
const { OPEN } = createRequire(join(root, "package.json"))("./config/closed-pages.js") as { OPEN: string[] };
const walk = (dir: string): string[] => readdirSync(join(root, dir)).flatMap((f) => {
  const p = `${dir}/${f}`;
  return statSync(join(root, p)).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : [];
});
const files = [
  "app/page.tsx", "app/layout.tsx",
  ...OPEN.filter((p) => !["admin", "admin2006", "api"].includes(p)).flatMap((p) => walk(`app/${p}`)),
  ...["components/art", "components/layout", "components/pages"].flatMap(walk),
  ...["site", "app", "faq", "nav", "team", "subpages", "emails", "privacy-copy"].map((f) => `config/${f}.ts`),
];

describe("what the website says (owner's rules, 30 Dec 2026)", () => {
  for (const f of files) {
    test(f, () => {
      const text = readFileSync(join(root, f), "utf8");
      assert.doesNotMatch(text, /insurance|lorem ipsum|revolutionary|next-gen|unlock your glow|AI-powered/i);
      assert.doesNotMatch(text, /15[ -]min/i);
      assert.doesNotMatch(text, /7[ -]day/i, "the refund period depends on the product");
      for (const [, digits] of text.matchAll(/(?:\+?91[ -]?)([6-9]\d{9})/g)) assert.ok(siteConfig.phone.endsWith(digits), digits);
    });
  }

  test("the main button opens WhatsApp with the message written", () => {
    assert.equal(MAIN_CTA.label, "Join early access");
    assert.equal(MAIN_CTA.href, `https://wa.me/${siteConfig.phone.replace(/\D/g, "")}?text=${encodeURIComponent("Hi Glowvai, I want early access")}`);
  });

  test("an enquiry is checked before it is saved", () => {
    const good = { kind: "partner", name: "Test Name", business: "Test Store", type: "Store", city: "Vijayawada", phone: "9000000000", consent: true };
    assert.equal(checkEnquiry(good).ok, true);
    assert.equal(checkEnquiry({ ...good, phone: "12" }).ok, false);
    assert.equal(checkEnquiry({ ...good, type: "Bank" }).ok, false);
    assert.equal(checkEnquiry({}).ok, false);
  });
});
