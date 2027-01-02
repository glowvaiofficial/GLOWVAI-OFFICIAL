import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

test("the admin door shows no customer leads and names no Google Sheet", () => {
  const page = readFileSync("app/admin2006/page.tsx", "utf8");
  assert.doesNotMatch(page, /googleSheet|spreadsheets|fetchLeads|image_url/);
  assert.match(page, /\/admin2006\/console/);
  assert.equal(existsSync("lib/googleSheet.ts"), false);
});
