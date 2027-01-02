import test from "node:test";
import assert from "node:assert/strict";
import { riderPhoneFor } from "../../lib/shop/riderPhone";

test("the number comes from the rider's application", async () => {
  const asked: string[] = [];
  const got = await riderPhoneFor({ phoneLast4: "3210", applicationId: "RAPP-u1" }, async (id) => { asked.push(id); return { contactNumber: "+919876543210" }; });
  assert.equal(got, "+919876543210");
  assert.deepEqual(asked, ["RAPP-u1"]);
});

test("no rider, no application, or a failed read gives no number and never throws", async () => {
  const never = async () => { throw new Error("down"); };
  assert.equal(await riderPhoneFor(null, never), null);
  assert.equal(await riderPhoneFor({ phoneLast4: "3210" }, never), null);
  assert.equal(await riderPhoneFor({ applicationId: "a/b" }, async () => ({ contactNumber: "9876543210" })), null);
  assert.equal(await riderPhoneFor({ applicationId: "RAPP-u1" }, never), null);
  assert.equal(await riderPhoneFor({ applicationId: "RAPP-u1" }, async () => null), null);
});
