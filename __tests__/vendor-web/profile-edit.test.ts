import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseProfilePatch } from "../../lib/vendor/profile-edit";
import { teamSetOf, toVendorMe } from "../../lib/vendor/state";

const STORE = "560038";
const hours = { openTime: "09:00", closeTime: "21:00", isOpenToday: true };

describe("parseProfilePatch", () => {
  test("store pincode first, extras deduplicated against it", () => {
    const r = parseProfilePatch({ servicePincodes: ["530017", STORE] }, STORE);
    assert.deepEqual(r.ok && r.value.servicePincodes, [STORE, "530017"]);
  });
  test("refuses duplicates, bad pincodes, non-arrays, unknown fields, empty body", () => {
    assert.equal(parseProfilePatch({ servicePincodes: ["530017", "530017"] }, STORE).ok, false);
    assert.equal(parseProfilePatch({ servicePincodes: ["53001"] }, STORE).ok, false);
    assert.equal(parseProfilePatch({ servicePincodes: [530017] }, STORE).ok, false);
    assert.equal(parseProfilePatch({ servicePincodes: "530017" }, STORE).ok, false);
    assert.equal(parseProfilePatch({ pincode: "530017" }, STORE).ok, false);
    assert.equal(parseProfilePatch({ servicePincodes: [], status: "APPROVED" }, STORE).ok, false);
    assert.equal(parseProfilePatch({}, STORE).ok, false);
    assert.equal(parseProfilePatch([], STORE).ok, false);
    assert.equal(parseProfilePatch(null, STORE).ok, false);
  });
  test("max 20 including the store pincode", () => {
    const nineteen = Array.from({ length: 19 }, (_, i) => String(530001 + i));
    assert.equal(parseProfilePatch({ servicePincodes: nineteen }, STORE).ok, true);
    assert.equal(parseProfilePatch({ servicePincodes: [...nineteen, "530100"] }, STORE).ok, false);
  });
  test("hours: valid, same times, bad format, missing flag, extra keys", () => {
    assert.deepEqual(parseProfilePatch({ operatingHours: hours }, STORE).ok && (parseProfilePatch({ operatingHours: hours }, STORE) as { value: unknown }).value, { operatingHours: hours });
    assert.equal(parseProfilePatch({ operatingHours: { ...hours, closeTime: "09:00" } }, STORE).ok, false);
    assert.equal(parseProfilePatch({ operatingHours: { ...hours, openTime: "9am" } }, STORE).ok, false);
    assert.equal(parseProfilePatch({ operatingHours: { openTime: "09:00", closeTime: "21:00" } }, STORE).ok, false);
    assert.equal(parseProfilePatch({ operatingHours: { ...hours, x: 1 } }, STORE).ok, false);
  });
});

describe("team-set overlay", () => {
  test("flags what the overlay sets", () => {
    assert.deepEqual(teamSetOf(null), { pincodes: false, hours: false });
    assert.deepEqual(teamSetOf({ serviceArea: "530017" }), { pincodes: true, hours: false });
    assert.deepEqual(teamSetOf({ hours: "08:00 to 20:00" }).hours, true);
  });
  test("the application view carries the flags", () => {
    const app = { storeName: "S", pincode: STORE, servicePincodes: [STORE], operatingHours: hours, applicationStatus: "APPROVED" };
    const me = toVendorMe("u1", app, { serviceArea: "530017" });
    assert.equal(me.application?.teamSet?.pincodes, true);
  });
});

describe("PATCH /api/vendor/profile route source", () => {
  const src = readFileSync("app/api/vendor/profile/route.ts", "utf8");
  test("rate limited, size capped, approval and team-set checks, writes only parsed fields", () => {
    assert.match(src, /vendorRoute\(\{ route: "profile-patch", ip: perMinute\(20\), user: perMinute\(10\) \}/);
    assert.match(src, /4 \* 1024/);
    assert.match(src, /mayManageStore/);
    assert.match(src, /teamSetOf/);
    assert.match(src, /\.\.\.parsed\.value, updatedAt/);
    assert.match(src, /export const OPTIONS/);
  });
});
