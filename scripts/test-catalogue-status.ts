import assert from "node:assert/strict";
import { fetchCatalogue } from "../lib/vendor-web/ops/catalogue";

// The vendor catalogue must read PUBLISHED and PUBLISHED_V2 (imported products shown only in the new apps).
async function main() {
  process.env.NEXT_PUBLIC_FIREBASE_API_KEY = "test-key";
  let sent: any = null;
  (globalThis as any).fetch = async (_url: string, init: { body: string }) => {
    sent = JSON.parse(init.body);
    return { ok: true, json: async () => [] };
  };
  await fetchCatalogue();
  const f = sent.structuredQuery.where.fieldFilter;
  assert.equal(f.field.fieldPath, "status");
  assert.equal(f.op, "IN");
  assert.deepEqual(f.value.arrayValue.values.map((v: { stringValue: string }) => v.stringValue), ["PUBLISHED", "PUBLISHED_V2"]);
  console.log("catalogue status filter ok");
}
main().catch((e) => { console.error(e); process.exit(1); });