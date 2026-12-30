import test from "node:test";
import assert from "node:assert/strict";
import { SLOW_DOC_TTL_MS, slowDocs } from "../../lib/shop/slowDocs";

test("a rider or store is read once in five minutes, however often tracking asks", async () => {
  let reads = 0;
  const get = slowDocs(async (_c, id) => { reads += 1; return { id }; });
  for (let i = 0; i < 40; i++) assert.deepEqual(await get("deliveryPartners", "r1", 1000 + i * 6000), { id: "r1" });
  assert.equal(reads, 1);
  await get("deliveryPartners", "r2", 2000);
  await get("vendorApplications", "r1", 2000);
  assert.equal(reads, 3);
  await get("deliveryPartners", "r1", 1000 + SLOW_DOC_TTL_MS);
  assert.equal(reads, 4);
});

test("a missing document or a failed read is not remembered", async () => {
  let answer: "none" | "fail" | "ok" = "none";
  const get = slowDocs(async () => { if (answer === "fail") throw new Error("down"); return answer === "ok" ? { name: "A" } : null; });
  assert.equal(await get("deliveryPartners", "r1", 1), null);
  answer = "fail";
  await assert.rejects(get("deliveryPartners", "r1", 2));
  answer = "ok";
  assert.deepEqual(await get("deliveryPartners", "r1", 3), { name: "A" });
});
