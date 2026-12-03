import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  ageOn, missingDocuments, parseDocumentUpload, parseRiderApplication, requestFulfilled, requiredDocKeys, summaryOf, withDocument, type DocSummary,
} from "../../lib/rider/application";
import { riderStateOf, toRiderMe } from "../../lib/rider/state";
import { EMPTY_FORM, buildBody, problemUpTo, stepForField, type RiderForm } from "../../lib/rider-web/form";

const NOW = Date.parse("2026-12-04T10:00:00Z");

const good = () => ({
  contactNumber: "98765 43210",
  city: "Bengaluru",
  pincode: "560001",
  servicePincodes: ["560002"],
  referralCode: "ab12cd",
  fullName: "  Ravi   Kumar ",
  dateOfBirth: "1998-05-20",
  gender: "male",
  streetAddress: "12 MG Road",
  state: "Karnataka",
  emergencyContact: { name: "Asha Kumar", contactNumber: "9123456780" },
  vehicleType: "SCOOTER",
  vehicleMake: "Honda",
  vehicleModel: "Activa",
  fuelType: "petrol",
  vehicleNumber: "ka-01 ab 1234",
  aadhaarLast4: "1234",
  pan: "abcde1234f",
  licenceNumber: "KA01 2011 0012345",
  licenceExpiry: "2030-01-31",
  insuranceExpiry: "2027-06-30",
  backgroundCheckConsent: true,
  payout: { bank: { holderName: "Ravi Kumar", bankName: "HDFC Bank", ifsc: "hdfc0001234", accLast4: "4321" } },
  agreements: { terms: true, earnings: true, dataProcessing: true },
});
const parse = (patch: Record<string, unknown> = {}) => parseRiderApplication({ ...good(), ...patch }, NOW);
const failField = (patch: Record<string, unknown>) => {
  const r = parse(patch);
  assert.equal(r.ok, false);
  return r.ok ? "" : r.field;
};

describe("rider application input", () => {
  test("a full application is normalised and sensitive numbers are reduced", () => {
    const r = parse();
    assert.ok(r.ok);
    if (!r.ok) return;
    const v = r.value;
    assert.equal(v.contactNumber, "+919876543210");
    assert.equal(v.fullName, "Ravi Kumar");
    assert.equal(v.vehicleNumber, "KA01AB1234");
    assert.equal(v.panLast4, "234F");
    assert.equal(v.aadhaarLast4, "1234");
    assert.equal(v.referralCode, "AB12CD");
    assert.ok(v.servicePincodes.includes("560001"));
    assert.equal(v.payout.bank?.ifsc, "HDFC0••••34");
    // The full PAN, IFSC and the PAN field itself are never part of the stored value.
    const stored = JSON.stringify(v);
    assert.ok(!stored.includes("ABCDE1234F"));
    assert.ok(!stored.includes("HDFC0001234"));
    assert.equal("pan" in v, false);
  });

  test("a full Aadhaar number is refused", () => {
    assert.equal(failField({ aadhaarLast4: "123456789012" }), "aadhaarLast4");
    assert.equal(failField({ aadhaarLast4: "12" }), "aadhaarLast4");
  });

  test("the rider must be 18 or older", () => {
    assert.equal(failField({ dateOfBirth: "2010-01-01" }), "dateOfBirth");
    assert.equal(ageOn("2008-12-04", NOW), 18);
    assert.equal(ageOn("2008-12-05", NOW), 17);
    assert.equal(failField({ dateOfBirth: "1998-02-31" }), "dateOfBirth");
  });

  test("a bicycle needs no licence, RC or insurance", () => {
    const r = parse({ vehicleType: "BICYCLE", vehicleNumber: "", licenceNumber: "", licenceExpiry: "", insuranceExpiry: "", vehicleMake: "", vehicleModel: "" });
    assert.ok(r.ok);
    if (r.ok) {
      assert.equal(r.value.licenceRequired, false);
      assert.equal(r.value.fuelType, "NONE");
      assert.equal(r.value.licenceNumber, undefined);
    }
    assert.deepEqual(requiredDocKeys(false), ["aadhaar_front", "aadhaar_back", "pan", "selfie", "vehicle_photo"]);
  });

  test("a low-speed EV needs no licence, a normal EV does", () => {
    const base = { vehicleType: "EV", licenceNumber: "", licenceExpiry: "", insuranceExpiry: "", vehicleNumber: "" };
    const low = parse({ ...base, evNeedsLicence: false });
    assert.ok(low.ok && !low.value.licenceRequired && low.value.fuelType === "ELECTRIC");
    assert.equal(failField({ ...base, evNeedsLicence: true }), "vehicleNumber");
  });

  test("motor vehicles need number, licence and unexpired dates", () => {
    assert.equal(failField({ vehicleNumber: "12345" }), "vehicleNumber");
    assert.equal(failField({ licenceNumber: "x" }), "licenceNumber");
    assert.equal(failField({ licenceExpiry: "2026-01-01" }), "licenceExpiry");
    assert.equal(failField({ insuranceExpiry: "2026-12-01" }), "insuranceExpiry");
  });

  test("PAN format, consent, emergency contact, payout and agreements are checked", () => {
    assert.equal(failField({ pan: "12345" }), "pan");
    assert.equal(failField({ backgroundCheckConsent: false }), "backgroundCheckConsent");
    assert.equal(failField({ emergencyContact: { name: "A B", contactNumber: "9876543210" } }), "emergencyContact.contactNumber");
    assert.equal(failField({ payout: {} }), "payout");
    assert.equal(failField({ payout: { bank: { holderName: "R K", bankName: "HDFC", ifsc: "HDFC0001234", accountNumber: "1234567890123" } } }), "payout.bank");
    assert.ok(parse({ payout: { upiVpa: "ravi@okhdfc" } }).ok);
    assert.equal(failField({ payout: { upiVpa: "bad" } }), "payout.upiVpa");
    assert.equal(failField({ agreements: { terms: true, earnings: false, dataProcessing: true } }), "agreements.earnings");
    assert.equal(failField({ agreements: { terms: true, earnings: true } }), "agreements.dataProcessing");
  });

  test("mobile, pincodes and referral code", () => {
    assert.equal(failField({ contactNumber: "12345" }), "contactNumber");
    assert.equal(failField({ servicePincodes: Array.from({ length: 25 }, (_, i) => String(560100 + i)) }), "servicePincodes");
    assert.equal(failField({ referralCode: "!!" }), "referralCode");
    assert.equal(failField({ vehicleType: "CAR" }), "vehicleType");
  });
});

describe("rider documents", () => {
  const jpeg = (n = 200) => `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(n, 1)]).toString("base64")}`;

  test("accepts a real image and refuses a fake, an unknown key and an oversized file", () => {
    const ok = parseDocumentUpload({ key: "aadhaar_front", dataUrl: jpeg() }, NOW);
    assert.ok(ok.ok && ok.value.name === "Aadhaar (front)" && ok.value.mime === "image/jpeg");
    assert.equal(parseDocumentUpload({ key: "aadhaar_front", dataUrl: `data:image/jpeg;base64,${Buffer.from("not an image").toString("base64")}` }, NOW).ok, false);
    assert.equal(parseDocumentUpload({ key: "passport", dataUrl: jpeg() }, NOW).ok, false);
    assert.equal(parseDocumentUpload({ key: "pan", dataUrl: jpeg(310 * 1024) }, NOW).ok, false);
    assert.equal(parseDocumentUpload({ key: "pan", dataUrl: "https://example.com/a.jpg" }, NOW).ok, false);
  });

  test("missing documents depend on the vehicle, and a re-upload after the request fulfils it", () => {
    const list: DocSummary[] = [];
    const add = (key: DocSummary["key"], at: number) => withDocument(list, { key, name: key, mime: "image/jpeg", size: 1, uploadedAt: at });
    assert.equal(missingDocuments(false, list).length, 5);
    assert.equal(missingDocuments(true, list).length, 10);
    const one = add("pan", 100);
    assert.equal(missingDocuments(false, one).includes("PAN card"), false);
    assert.equal(requestFulfilled(["PAN card"], one, 50), true);
    assert.equal(requestFulfilled(["PAN card"], one, 100), false);
    assert.equal(requestFulfilled([], one, 0), false);
    assert.equal(summaryOf({ documentsSummary: [{ key: "pan", mime: "image/png", size: 5, uploadedAt: 1 }, { key: "evil" }] }).length, 1);
  });
});

describe("rider state (application plus admin overlay)", () => {
  const app = { fullName: "R", submittedAt: 10, resubmittedAt: 0, licenceRequired: true, documentsSummary: [] as unknown[] };
  const ov = (o: Record<string, unknown>) => ({ overlayUpdatedAt: "2026-12-03T10:00:00.000Z", ...o });

  test("no application, a draft, then submitted", () => {
    assert.equal(riderStateOf(null, null).state, "NO_APPLICATION");
    assert.equal(riderStateOf({ draft: true }, null).state, "NO_APPLICATION");
    assert.equal(toRiderMe("u1", { draft: true }, null).application, null);
    assert.equal(riderStateOf(app, null).state, "SUBMITTED");
    assert.equal(riderStateOf(app, ov({ applicationStatus: "UNDER_REVIEW" })).state, "UNDER_REVIEW");
  });

  test("only an approved, active rider can deliver", () => {
    assert.equal(riderStateOf(app, ov({ applicationStatus: "APPROVED", operationalStatus: "ACTIVE" })).canDeliver, true);
    assert.equal(riderStateOf(app, ov({ applicationStatus: "APPROVED" })).canDeliver, true);
    for (const status of ["REJECTED", "UNDER_REVIEW", "DOCUMENTS_REQUESTED", "SUBMITTED"]) assert.equal(riderStateOf(app, ov({ applicationStatus: status })).canDeliver, false);
    const sus = riderStateOf(app, ov({ applicationStatus: "APPROVED", operationalStatus: "SUSPENDED", history: [{ at: "2026-12-03T10:00:00Z", reason: "Complaints" }] }));
    assert.deepEqual([sus.state, sus.canDeliver, sus.reason], ["SUSPENDED", false, "Complaints"]);
  });

  test("rejection shows the reason; a resubmit after the decision goes back to the queue", () => {
    const rejected = ov({ applicationStatus: "REJECTED", history: [{ at: "2026-12-03T09:00:00Z", reason: "Blurry ID" }] });
    const r = riderStateOf(app, rejected);
    assert.deepEqual([r.state, r.reason], ["REJECTED", "Blurry ID"]);
    assert.equal(riderStateOf({ ...app, resubmittedAt: Date.parse("2026-12-04T00:00:00Z") }, rejected).state, "SUBMITTED");
  });

  test("documents requested lists missing and rejected documents with per-document verdicts", () => {
    const o = ov({
      applicationStatus: "DOCUMENTS_REQUESTED",
      documents: [
        { key: "pan", name: "PAN card", status: "MISSING" },
        { key: "rc_front", name: "Vehicle RC (front)", status: "REJECTED", reason: "Expired" },
        { key: "selfie", name: "Profile selfie", status: "APPROVED" },
        { key: "insurance", name: "Vehicle insurance", status: "PRESENT" },
      ],
    });
    const r = riderStateOf(app, o);
    assert.deepEqual(r.requestedDocuments, ["PAN card", "Vehicle RC (front)"]);
    const me = toRiderMe("u1", app, o);
    assert.equal(me.documentReviews.rc_front.reason, "Expired");
    assert.equal(me.documentReviews.selfie.status, "APPROVED");
    assert.equal("insurance" in me.documentReviews, false);
  });

  test("the rider view never carries a full sensitive number", () => {
    const me = toRiderMe("u1", { ...app, aadhaarLast4: "1234", panLast4: "234F", payout: { bank: { holderName: "R", bankName: "HDFC", ifsc: "HDFC0001234", accLast4: "4321" } } }, null);
    const json = JSON.stringify(me);
    assert.ok(json.includes("HDFC0••••34"));
    assert.ok(!json.includes("HDFC0001234"));
  });
});

describe("onboarding form", () => {
  const full: RiderForm = {
    ...EMPTY_FORM,
    mobile: "9876543210", city: "Bengaluru", pincode: "560001", fullName: "Ravi Kumar", dateOfBirth: "1998-05-20", streetAddress: "12 MG Road", state: "Karnataka",
    ecName: "Asha", ecMobile: "9123456780", vehicleType: "SCOOTER", vehicleMake: "Honda", vehicleModel: "Activa", vehicleNumber: "KA01AB1234",
    aadhaarLast4: "1234", pan: "ABCDE1234F", licenceNumber: "KA01201100123", licenceExpiry: "2030-01-31", insuranceExpiry: "2999-01-01", backgroundCheckConsent: true,
    bankHolder: "Ravi", bankName: "HDFC", ifsc: "HDFC0001234", accLast4: "4321", terms: true, earnings: true, dataProcessing: true,
  };

  test("the page runs the server parser, so the same body passes both", () => {
    assert.equal(problemUpTo("review", { ...full, insuranceExpiry: "2030-12-31" }), null);
  });

  test("problems in later steps are not shown early; earlier ones are", () => {
    const empty = problemUpTo("account", EMPTY_FORM);
    assert.equal(empty?.step, "account");
    assert.equal(problemUpTo("account", { ...full, terms: false, insuranceExpiry: "2030-12-31" }), null);
    assert.equal(problemUpTo("payout", { ...full, mobile: "1" })?.step, "account");
    assert.equal(stepForField("payout.bank.ifsc"), "payout");
    assert.equal(stepForField("emergencyContact.name"), "personal");
    assert.equal(buildBody(full).agreements.terms, true);
  });
});
