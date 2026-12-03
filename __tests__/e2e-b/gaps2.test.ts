import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { checkServiceable, readAreaRow, openAreaNamesFor, isAreaOpen, type AreaRow } from "../../lib/shop/serviceAreas";
import { maintenanceActive } from "../../lib/shop/maintenance";
import { readMaintenance } from "../../lib/shop/homeLayout";
import { operatingVendor, overlayHours, overlayPincodes, toVendorMe } from "../../lib/vendor/state";
import { offerBlock } from "../../lib/vendor/orders";

const NOON_IST = Date.UTC(2026, 11, 2, 6, 30); // 12:00 IST
const area = (over: Partial<AreaRow> = {}): AreaRow => ({ area: "Indiranagar", pincodes: ["560038"], acceptingOrders: true, suspendedUntil: null, holidays: [], hours: "", ...over });

describe("service areas (shop)", () => {
  test("no area configured: everything is serviceable (safe default)", () => {
    assert.equal(checkServiceable([], "999999", NOON_IST).serviceable, true);
  });
  test("a pincode no area covers is refused with a clear message", () => {
    const v = checkServiceable([area()], "999999", NOON_IST);
    assert.equal(v.serviceable, false);
    if (!v.serviceable) assert.match(v.message, /do not deliver/);
  });
  test("a paused, suspended, holiday or out-of-hours area refuses", () => {
    assert.equal(checkServiceable([area()], "560038", NOON_IST).serviceable, true);
    assert.equal(checkServiceable([area({ acceptingOrders: false })], "560038", NOON_IST).serviceable, false);
    assert.equal(checkServiceable([area({ suspendedUntil: NOON_IST + 1000 })], "560038", NOON_IST).serviceable, false);
    assert.equal(checkServiceable([area({ holidays: ["2026-12-02"] })], "560038", NOON_IST).serviceable, false);
    assert.equal(checkServiceable([area({ hours: "13:00 to 20:00" })], "560038", NOON_IST).serviceable, false);
    assert.equal(isAreaOpen(area({ hours: "09:00 to 21:00" }), NOON_IST), true);
  });
  test("another open area covering the pincode keeps it serviceable", () => {
    const areas = [area({ acceptingOrders: false }), area({ area: "Second" })];
    assert.deepEqual(openAreaNamesFor(areas, "560038", NOON_IST), ["Second"]);
    assert.equal(checkServiceable(areas, "560038", NOON_IST).serviceable, true);
  });
  test("readAreaRow ignores unconfigured and malformed documents", () => {
    assert.equal(readAreaRow("x", { configured: false, area: "x" }), null);
    assert.equal(readAreaRow("x", null), null);
    assert.deepEqual(readAreaRow("A", { pincodes: ["560001", "bad"], acceptingOrders: true })?.pincodes, ["560001"]);
  });
});

describe("maintenance", () => {
  test("reads the saved flag like the layout API", () => {
    assert.equal(maintenanceActive(readMaintenance({ maintenance: { enabled: true, message: "Back soon" } })), true);
    assert.equal(maintenanceActive(readMaintenance({ maintenance: { enabled: false } })), false);
    assert.equal(maintenanceActive(readMaintenance(undefined)), false);
  });
});

describe("admin vendor profile overlay reaches the vendor API", () => {
  const app = { storeName: "S", servicePincodes: ["560001"], operatingHours: { openTime: "09:00", closeTime: "18:00", isOpenToday: true }, isOnline: true, lastSeenAt: NOON_IST };
  test("hours and pincodes from the overlay replace the store's own", () => {
    const o = { applicationStatus: "APPROVED", operationalStatus: "ACTIVE", serviceArea: "560077, 560078", hours: "10:00 to 20:00" };
    assert.deepEqual(overlayPincodes(o), ["560077", "560078"]);
    assert.deepEqual(overlayHours(o), { openTime: "10:00", closeTime: "20:00" });
    const me = toVendorMe("u", app, o);
    assert.deepEqual(me.application?.servicePincodes, ["560077", "560078"]);
    assert.equal(me.application?.operatingHours.openTime, "10:00");
    assert.deepEqual(operatingVendor("u", app, o).servicePincodes, ["560077", "560078"]);
  });
  test("junk in the overlay is ignored", () => {
    assert.equal(overlayPincodes({ serviceArea: "Indiranagar" }), null);
    assert.equal(overlayHours({ hours: "all day" }), null);
  });
  test("an assigned admin area restricts offers to its open pincodes", () => {
    const o = { applicationStatus: "APPROVED", operationalStatus: "ACTIVE", serviceArea: "Indiranagar" };
    const order = { status: "PLACED", shippingAddress: { pincode: "560001" } };
    const open = operatingVendor("u", { ...app, servicePincodes: ["560001", "560038"] }, o, [area()], NOON_IST);
    assert.deepEqual(open.areaPincodes, ["560038"]);
    assert.equal(offerBlock(order, open, NOON_IST), "AREA");
    assert.equal(offerBlock({ ...order, shippingAddress: { pincode: "560038" } }, open, NOON_IST), null);
    const paused = operatingVendor("u", { ...app, servicePincodes: ["560038"] }, o, [area({ acceptingOrders: false })], NOON_IST);
    assert.equal(offerBlock({ ...order, shippingAddress: { pincode: "560038" } }, paused, NOON_IST), "AREA");
    // not assigned to a configured area: existing pincode logic only
    const free = operatingVendor("u", app, { ...o, serviceArea: "" }, [area()], NOON_IST);
    assert.equal(offerBlock(order, free, NOON_IST), null);
  });
});

describe("staff re-offer targets one store for a while", () => {
  const vendor = operatingVendor("v2", { servicePincodes: ["560001"], isOnline: true, lastSeenAt: NOON_IST }, { applicationStatus: "APPROVED", operationalStatus: "ACTIVE" });
  const order = (d: object) => ({ status: "PLACED", shippingAddress: { pincode: "560001" }, dispatch: d });
  test("other stores are blocked until targetUntil, the target and later everyone see it", () => {
    assert.equal(offerBlock(order({ targetVendorUid: "v1", targetUntil: NOON_IST + 60_000 }), vendor, NOON_IST), "TARGETED");
    assert.equal(offerBlock(order({ targetVendorUid: "v2", targetUntil: NOON_IST + 60_000 }), vendor, NOON_IST), null);
    assert.equal(offerBlock(order({ targetVendorUid: "v1", targetUntil: NOON_IST - 1 }), vendor, NOON_IST), null);
  });
});
