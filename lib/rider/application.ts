// The delivery partner's own application (riderApplications/RAPP-{uid}, written by this server) and its documents.
// Pure functions only: the input checks, the document rules and the masked views. Nothing here touches the database.
// It mirrors lib/vendor/validation.ts and lib/vendor/documents.ts so a rider is checked the same way a store is.
// Sensitive numbers are never stored whole: Aadhaar and PAN keep only the last 4 characters, the bank account only its last 4 digits.
import { indianMobile, text } from "../shop/text";
import { INDIA_BOUNDS, MAX_SERVICE_PINCODES, PAN_RE, PINCODE_RE, UPI_RE, parseBank, parseServicePincodes, type Result } from "../vendor/validation";

export { MAX_SERVICE_PINCODES, INDIA_BOUNDS };

export const applicationIdFor = (uid: string) => `RAPP-${uid}`;
export const AGREEMENTS_VERSION = "2026-12";

export const VEHICLE_TYPES = ["MOTORBIKE", "SCOOTER", "BICYCLE", "EV"] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];
export const VEHICLE_LABEL: Record<VehicleType, string> = { MOTORBIKE: "Bike", SCOOTER: "Scooter", BICYCLE: "Bicycle", EV: "Electric vehicle (EV)" };
export const FUEL_TYPES = ["PETROL", "CNG", "ELECTRIC", "NONE"] as const;
export type FuelType = (typeof FUEL_TYPES)[number];
export const FUEL_LABEL: Record<FuelType, string> = { PETROL: "Petrol", CNG: "CNG", ELECTRIC: "Electric", NONE: "None (pedal)" };
export const GENDERS = ["FEMALE", "MALE", "OTHER", "PREFER_NOT_TO_SAY"] as const;
export const MIN_AGE = 18;

/** Licence, RC and insurance are needed for a bike or scooter, and for an EV unless it is a low-speed model that needs no licence. */
export const licenceRequiredFor = (vehicle: VehicleType, evNeedsLicence: boolean): boolean => vehicle === "MOTORBIKE" || vehicle === "SCOOTER" || (vehicle === "EV" && evNeedsLicence);

// A vehicle registration such as KA01AB1234 or MH12A1234 (spaces and hyphens are ignored).
export const VEHICLE_NUMBER_RE = /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/;
// A driving licence number such as KA0120110012345 (letters and digits, spaces and hyphens ignored).
export const LICENCE_RE = /^[A-Z]{2}[A-Z0-9]{8,16}$/;
export const REFERRAL_RE = /^[A-Z0-9]{4,12}$/;
export const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export const DOC_KEYS = {
  aadhaar_front: "Aadhaar (front)",
  aadhaar_back: "Aadhaar (back)",
  pan: "PAN card",
  licence_front: "Driving licence (front)",
  licence_back: "Driving licence (back)",
  rc_front: "Vehicle RC (front)",
  rc_back: "Vehicle RC (back)",
  insurance: "Vehicle insurance",
  selfie: "Profile selfie",
  vehicle_photo: "Vehicle photo",
  id_selfie: "Selfie holding your ID",
} as const;
export type DocKey = keyof typeof DOC_KEYS;
export const DOC_KEY_LIST = Object.keys(DOC_KEYS) as DocKey[];
export const MAX_DOC_BYTES = 300 * 1024;
/** base64 of MAX_DOC_BYTES plus the data URL prefix and the JSON around it. */
export const MAX_DOC_BODY_BYTES = 420 * 1024;
export const MAX_APPLICATION_BODY_BYTES = 16 * 1024;
export const DOC_MIMES = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;

/** Documents the team needs before it can approve. The selfie holding the ID is optional everywhere. */
export function requiredDocKeys(licenceRequired: boolean): DocKey[] {
  const base: DocKey[] = ["aadhaar_front", "aadhaar_back", "pan", "selfie", "vehicle_photo"];
  return licenceRequired ? [...base, "licence_front", "licence_back", "rc_front", "rc_back", "insurance"] : base;
}

export interface DocSummary {
  key: DocKey;
  name: string;
  mime: string;
  size: number;
  uploadedAt: number;
}
export interface DocUpload extends DocSummary {
  dataUrl: string;
}

const fail = (field: string, error: string): { ok: false; error: string; field: string } => ({ ok: false, error, field });
type Doc = Record<string, unknown>;

const SIGNATURES: Record<string, (b: Buffer) => boolean> = {
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) => b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])),
  "image/webp": (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
  "application/pdf": (b) => b.subarray(0, 4).toString("latin1") === "%PDF",
};

/** One uploaded document: a JPG, PNG, WebP or PDF of at most 300 KB whose first bytes match its declared type. */
export function parseDocumentUpload(body: unknown, now: number): Result<DocUpload> {
  const b = (body && typeof body === "object" && !Array.isArray(body) ? body : {}) as Doc;
  const key = typeof b.key === "string" ? b.key : "";
  if (!(DOC_KEY_LIST as string[]).includes(key)) return fail("key", "Choose which document this is.");
  const url = typeof b.dataUrl === "string" ? b.dataUrl : "";
  const m = /^data:([a-z]+\/[a-z.+-]+);base64,([A-Za-z0-9+/]+={0,2})$/.exec(url);
  if (!m) return fail("dataUrl", "Upload a photo (JPG, PNG, WebP) or a PDF.");
  const mime = m[1];
  if (!(DOC_MIMES as readonly string[]).includes(mime)) return fail("dataUrl", "Only JPG, PNG, WebP or PDF files are accepted.");
  const bytes = Buffer.from(m[2], "base64");
  if (bytes.length === 0) return fail("dataUrl", "That file is empty.");
  if (bytes.length > MAX_DOC_BYTES) return fail("dataUrl", `The file is too large. Keep it under ${Math.round(MAX_DOC_BYTES / 1024)} KB (a smaller photo or a compressed PDF).`);
  if (!SIGNATURES[mime](bytes)) return fail("dataUrl", "That file does not look like a real " + mime.split("/")[1].toUpperCase() + ".");
  return { ok: true, value: { key: key as DocKey, name: DOC_KEYS[key as DocKey], mime, size: bytes.length, uploadedAt: now, dataUrl: url } };
}

export function summaryOf(app: Doc | null | undefined): DocSummary[] {
  const raw = Array.isArray(app?.documentsSummary) ? (app?.documentsSummary as unknown[]) : [];
  return raw
    .map((r) => (r ?? {}) as Doc)
    .filter((r) => typeof r.key === "string" && (DOC_KEY_LIST as string[]).includes(r.key))
    .map((r) => ({ key: r.key as DocKey, name: DOC_KEYS[r.key as DocKey], mime: String(r.mime ?? ""), size: Number(r.size) || 0, uploadedAt: Number(r.uploadedAt) || 0 }));
}

export function withDocument(list: DocSummary[], next: DocSummary): DocSummary[] {
  return [...list.filter((d) => d.key !== next.key), next].sort((a, b) => DOC_KEY_LIST.indexOf(a.key) - DOC_KEY_LIST.indexOf(b.key));
}

/** Names of the required documents still missing. */
export function missingDocuments(licenceRequired: boolean, list: DocSummary[]): string[] {
  return requiredDocKeys(licenceRequired)
    .filter((k) => !list.some((d) => d.key === k))
    .map((k) => DOC_KEYS[k]);
}

export const keysForNames = (names: string[]): DocKey[] => DOC_KEY_LIST.filter((k) => names.includes(DOC_KEYS[k]));

/** Every requested document has an upload newer than the team's request. */
export function requestFulfilled(requested: string[], list: DocSummary[], decisionAt: number): boolean {
  const keys = keysForNames(requested);
  return keys.length > 0 && keys.every((k) => (list.find((d) => d.key === k)?.uploadedAt ?? 0) > decisionAt);
}

/** "2026-12-04" to the date's time in ms (UTC midnight), or NaN. Rejects dates like 2026-02-31. */
export function dateMs(v: string): number {
  if (!DATE_RE.test(v)) return NaN;
  const t = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().startsWith(v) ? t : NaN;
}

/** Whole years between a birth date (YYYY-MM-DD) and `now`. */
export function ageOn(dob: string, now: number): number {
  const born = dateMs(dob);
  if (Number.isNaN(born)) return NaN;
  const b = new Date(born);
  const n = new Date(now);
  let age = n.getUTCFullYear() - b.getUTCFullYear();
  if (n.getUTCMonth() < b.getUTCMonth() || (n.getUTCMonth() === b.getUTCMonth() && n.getUTCDate() < b.getUTCDate())) age -= 1;
  return age;
}

/** Days until a YYYY-MM-DD expiry (negative once expired). */
export const daysUntil = (expiry: string, now: number): number => Math.floor((dateMs(expiry) - now) / 86_400_000);

// ── The application form ──────────────────────────────────────────────────────────────────────

export interface RiderApplicationFields {
  fullName: string;
  /** +91 and 10 digits. */
  contactNumber: string;
  dateOfBirth: string;
  gender?: (typeof GENDERS)[number];
  streetAddress: string;
  city: string;
  state: string;
  pincode: string;
  servicePincodes: string[];
  referralCode?: string;
  emergencyContact: { name: string; contactNumber: string };
  vehicleType: VehicleType;
  vehicleMake: string;
  vehicleModel: string;
  fuelType: FuelType;
  vehicleNumber: string;
  evNeedsLicence: boolean;
  /** Licence, RC and insurance are required for this vehicle. */
  licenceRequired: boolean;
  licenceNumber?: string;
  licenceExpiry?: string;
  insuranceExpiry?: string;
  /** Only the last 4 digits of the Aadhaar number and the last 4 characters of the PAN are ever stored. */
  aadhaarLast4: string;
  panLast4: string;
  backgroundCheckConsent: true;
  /** At least one of the two. The bank holds only masked values (see parseBank). */
  payout: { bank?: { holderName: string; bankName: string; ifsc: string; accLast4: string; upiVpa?: string }; upiVpa?: string };
  agreements: { terms: true; earnings: true; dataProcessing: true; version: string };
}

function personName(v: unknown, field: string, label: string): Result<string> {
  const cap = `${label[0].toUpperCase()}${label.slice(1)}`;
  if (typeof v !== "string") return fail(field, `Enter ${label}.`);
  const s = v.trim().replace(/\s+/g, " ");
  if (s.length < 2 || s.length > 120) return fail(field, `${cap} must be 2 to 120 characters.`);
  if (/[<>]/.test(s)) return fail(field, `${cap} has characters that are not allowed.`);
  return { ok: true, value: s };
}

const compact = (v: unknown, max: number) => text(v, max).toUpperCase().replace(/[\s-]+/g, "");
const obj = (v: unknown): Doc => (v && typeof v === "object" && !Array.isArray(v) ? (v as Doc) : {});

function futureDate(v: unknown, field: string, label: string, now: number): Result<string> {
  const s = text(v, 12);
  const t = dateMs(s);
  if (Number.isNaN(t)) return fail(field, `Enter the ${label} expiry date as day, month and year.`);
  if (t <= now) return fail(field, `The ${label} has expired. Renew it before you apply.`);
  if (t > now + 40 * 365 * 86_400_000) return fail(field, `Check the ${label} expiry date.`);
  return { ok: true, value: s };
}

export function parseRiderApplication(body: unknown, now: number = Date.now()): Result<RiderApplicationFields> {
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("body", "Send the application details.");
  const b = body as Doc;

  // 1. Account
  const mobile = indianMobile(b.contactNumber);
  if (!mobile) return fail("contactNumber", "Enter a 10-digit Indian mobile number.");
  const city = text(b.city, 81);
  if (city.length < 2 || city.length > 80) return fail("city", "Enter your city or area.");
  const pincode = text(b.pincode, 10);
  if (!PINCODE_RE.test(pincode)) return fail("pincode", "Enter your 6-digit home pincode.");
  const service = parseServicePincodes(b.servicePincodes, pincode);
  if (!service.ok) return fail("servicePincodes", service.error.replace("your store delivers to", "you want to deliver in").replace("the store's own", "your home pincode"));
  let referralCode: string | undefined;
  if (b.referralCode !== undefined && b.referralCode !== null && b.referralCode !== "") {
    referralCode = compact(b.referralCode, 20);
    if (!REFERRAL_RE.test(referralCode)) return fail("referralCode", "A referral code has 4 to 12 letters or digits. Leave it empty if you have none.");
  }

  // 2. Personal
  const fullName = personName(b.fullName, "fullName", "your full name");
  if (!fullName.ok) return fullName;
  const dob = text(b.dateOfBirth, 12);
  const age = ageOn(dob, now);
  if (Number.isNaN(age)) return fail("dateOfBirth", "Enter your date of birth as day, month and year.");
  if (age < MIN_AGE) return fail("dateOfBirth", `You must be at least ${MIN_AGE} years old to deliver with GlowVai.`);
  if (age > 80) return fail("dateOfBirth", "Check your date of birth.");
  let gender: RiderApplicationFields["gender"];
  if (b.gender !== undefined && b.gender !== null && b.gender !== "") {
    const g = text(b.gender, 24).toUpperCase();
    if (!(GENDERS as readonly string[]).includes(g)) return fail("gender", "Choose one of the listed options, or leave it empty.");
    gender = g as RiderApplicationFields["gender"];
  }
  const street = text(b.streetAddress, 301);
  if (street.length < 5 || street.length > 300) return fail("streetAddress", "Enter your home address (5 to 300 characters).");
  const state = text(b.state, 81);
  if (state.length < 2 || state.length > 80) return fail("state", "Enter the state.");
  const ec = obj(b.emergencyContact);
  const ecName = personName(ec.name, "emergencyContact.name", "your emergency contact's name");
  if (!ecName.ok) return ecName;
  const ecMobile = indianMobile(ec.contactNumber);
  if (!ecMobile) return fail("emergencyContact.contactNumber", "Enter a 10-digit mobile number for your emergency contact.");
  if (ecMobile === mobile) return fail("emergencyContact.contactNumber", "Your emergency contact must be a different number from yours.");

  // 3. Vehicle
  const vehicleType = text(b.vehicleType, 20).toUpperCase();
  if (!(VEHICLE_TYPES as readonly string[]).includes(vehicleType)) return fail("vehicleType", "Choose your vehicle: bike, scooter, bicycle or EV.");
  const vehicle = vehicleType as VehicleType;
  const evNeedsLicence = vehicle === "EV" ? b.evNeedsLicence !== false : vehicle !== "BICYCLE";
  const licenceRequired = licenceRequiredFor(vehicle, evNeedsLicence);
  const make = text(b.vehicleMake, 41);
  if (vehicle !== "BICYCLE" && (make.length < 2 || make.length > 40)) return fail("vehicleMake", "Enter the vehicle make, for example Honda.");
  const model = text(b.vehicleModel, 41);
  if (vehicle !== "BICYCLE" && (model.length < 1 || model.length > 40)) return fail("vehicleModel", "Enter the vehicle model, for example Activa.");
  let fuel = text(b.fuelType, 12).toUpperCase() as FuelType;
  if (vehicle === "BICYCLE") fuel = "NONE";
  else if (vehicle === "EV") fuel = "ELECTRIC";
  else if (!(FUEL_TYPES as readonly string[]).includes(fuel) || fuel === "NONE" || fuel === "ELECTRIC") return fail("fuelType", "Choose the fuel: petrol or CNG.");
  let plate = "";
  if (vehicle !== "BICYCLE" && (vehicle !== "EV" || licenceRequired)) {
    plate = compact(b.vehicleNumber, 20);
    if (!VEHICLE_NUMBER_RE.test(plate)) return fail("vehicleNumber", "Enter the vehicle registration number, for example KA01AB1234.");
  }

  // 4. Documents: only the numbers and dates; the images are uploaded separately.
  const aadhaar = typeof b.aadhaarLast4 === "string" || typeof b.aadhaarLast4 === "number" ? String(b.aadhaarLast4).trim() : "";
  if (!/^\d{4}$/.test(aadhaar)) return fail("aadhaarLast4", "Enter only the last 4 digits of your Aadhaar number.");
  // The full PAN is checked for its format and then reduced to its last 4 characters.
  const pan = compact(b.pan, 12);
  if (!PAN_RE.test(pan)) return fail("pan", "Enter a valid PAN, for example ABCDE1234F. We keep only the last 4 characters.");
  if (b.backgroundCheckConsent !== true) return fail("backgroundCheckConsent", "Please agree to the police verification and background check.");

  let licenceNumber: string | undefined;
  let licenceExpiry: string | undefined;
  let insuranceExpiry: string | undefined;
  if (licenceRequired) {
    licenceNumber = compact(b.licenceNumber, 30);
    if (!LICENCE_RE.test(licenceNumber)) return fail("licenceNumber", "Enter your driving licence number, for example KA0120110012345.");
    const le = futureDate(b.licenceExpiry, "licenceExpiry", "driving licence", now);
    if (!le.ok) return le;
    licenceExpiry = le.value;
    const ie = futureDate(b.insuranceExpiry, "insuranceExpiry", "vehicle insurance", now);
    if (!ie.ok) return ie;
    insuranceExpiry = ie.value;
  }

  // 5. Payout
  const payout = obj(b.payout);
  const hasBank = payout.bank !== undefined && payout.bank !== null;
  const hasUpi = payout.upiVpa !== undefined && payout.upiVpa !== null && payout.upiVpa !== "";
  if (!hasBank && !hasUpi) return fail("payout", "Add a bank account or a UPI id so we can pay you.");
  const outPayout: RiderApplicationFields["payout"] = {};
  if (hasBank) {
    const bank = parseBank(payout.bank);
    if (!bank.ok) return fail(`payout.${bank.field}`, bank.error);
    outPayout.bank = bank.value;
  }
  if (hasUpi) {
    const upi = text(payout.upiVpa, 100);
    if (!UPI_RE.test(upi)) return fail("payout.upiVpa", "Enter a valid UPI id (for example name@okhdfc).");
    outPayout.upiVpa = upi;
  }

  // 6. Agreements
  const ag = obj(b.agreements);
  if (ag.terms !== true) return fail("agreements.terms", "Accept the rider terms to continue.");
  if (ag.earnings !== true) return fail("agreements.earnings", "Accept the payment and earnings terms to continue.");
  if (ag.dataProcessing !== true) return fail("agreements.dataProcessing", "Agree to how we process your data to continue.");

  const out: RiderApplicationFields = {
    fullName: fullName.value,
    contactNumber: `+91${mobile}`,
    dateOfBirth: dob,
    streetAddress: street,
    city,
    state,
    pincode,
    servicePincodes: service.value,
    emergencyContact: { name: ecName.value, contactNumber: `+91${ecMobile}` },
    vehicleType: vehicle,
    vehicleMake: vehicle === "BICYCLE" ? "" : make,
    vehicleModel: vehicle === "BICYCLE" ? "" : model,
    fuelType: fuel,
    vehicleNumber: plate,
    evNeedsLicence,
    licenceRequired,
    aadhaarLast4: aadhaar,
    panLast4: pan.slice(-4),
    backgroundCheckConsent: true,
    payout: outPayout,
    agreements: { terms: true, earnings: true, dataProcessing: true, version: AGREEMENTS_VERSION },
  };
  if (gender) out.gender = gender;
  if (referralCode) out.referralCode = referralCode;
  if (licenceNumber) out.licenceNumber = licenceNumber;
  if (licenceExpiry) out.licenceExpiry = licenceExpiry;
  if (insuranceExpiry) out.insuranceExpiry = insuranceExpiry;
  return { ok: true, value: out };
}
