// The rider onboarding form as plain data: the steps, the request body for POST /api/rider/application, and the step checks.
// The checks run the server's own parser (lib/rider/application.ts), so the page and the API can never disagree.
import { parseRiderApplication, requiredDocKeys, licenceRequiredFor, type DocKey, type VehicleType } from "../rider/application";
import type { RiderApplicationView } from "../rider/state";

export interface RiderForm {
  // 1 Account
  mobile: string;
  city: string;
  pincode: string;
  extraPincodes: string[];
  referralCode: string;
  // 2 Personal
  fullName: string;
  dateOfBirth: string;
  gender: string;
  streetAddress: string;
  state: string;
  ecName: string;
  ecMobile: string;
  // 3 Vehicle
  vehicleType: string;
  vehicleMake: string;
  vehicleModel: string;
  fuelType: string;
  vehicleNumber: string;
  evNeedsLicence: boolean;
  // 4 Documents (numbers; the images are uploaded in the same step)
  aadhaarLast4: string;
  /** Full PAN, typed for this submission only. It is never prefilled or kept as a draft. */
  pan: string;
  licenceNumber: string;
  licenceExpiry: string;
  insuranceExpiry: string;
  backgroundCheckConsent: boolean;
  // 5 Payout
  bankHolder: string;
  bankName: string;
  ifsc: string;
  accLast4: string;
  upiVpa: string;
  // 6 Agreements
  terms: boolean;
  earnings: boolean;
  dataProcessing: boolean;
}

export const EMPTY_FORM: RiderForm = {
  mobile: "", city: "", pincode: "", extraPincodes: [], referralCode: "",
  fullName: "", dateOfBirth: "", gender: "", streetAddress: "", state: "", ecName: "", ecMobile: "",
  vehicleType: "", vehicleMake: "", vehicleModel: "", fuelType: "PETROL", vehicleNumber: "", evNeedsLicence: true,
  aadhaarLast4: "", pan: "", licenceNumber: "", licenceExpiry: "", insuranceExpiry: "", backgroundCheckConsent: false,
  bankHolder: "", bankName: "", ifsc: "", accLast4: "", upiVpa: "",
  terms: false, earnings: false, dataProcessing: false,
};

export type StepId = "account" | "personal" | "vehicle" | "documents" | "payout" | "agreements" | "review";
export const STEPS: { id: StepId; label: string }[] = [
  { id: "account", label: "Account" },
  { id: "personal", label: "Personal" },
  { id: "vehicle", label: "Vehicle" },
  { id: "documents", label: "Documents" },
  { id: "payout", label: "Payout" },
  { id: "agreements", label: "Agreements" },
  { id: "review", label: "Review" },
];

/** The step a server field name belongs to (first segment of the field). */
export function stepForField(field: string): StepId {
  const f = field.split(".")[0];
  if (["contactNumber", "city", "pincode", "servicePincodes", "referralCode"].includes(f)) return "account";
  if (["fullName", "dateOfBirth", "gender", "streetAddress", "state", "emergencyContact"].includes(f)) return "personal";
  if (["vehicleType", "vehicleMake", "vehicleModel", "fuelType", "vehicleNumber"].includes(f)) return "vehicle";
  if (["aadhaarLast4", "pan", "licenceNumber", "licenceExpiry", "insuranceExpiry", "backgroundCheckConsent"].includes(f)) return "documents";
  if (f === "payout") return "payout";
  return "agreements";
}

export function buildBody(form: RiderForm) {
  const bank = form.bankHolder || form.bankName || form.ifsc || form.accLast4;
  return {
    contactNumber: form.mobile,
    city: form.city,
    pincode: form.pincode,
    servicePincodes: form.extraPincodes,
    referralCode: form.referralCode || undefined,
    fullName: form.fullName,
    dateOfBirth: form.dateOfBirth,
    gender: form.gender || undefined,
    streetAddress: form.streetAddress,
    state: form.state,
    emergencyContact: { name: form.ecName, contactNumber: form.ecMobile },
    vehicleType: form.vehicleType,
    vehicleMake: form.vehicleMake,
    vehicleModel: form.vehicleModel,
    fuelType: form.fuelType,
    vehicleNumber: form.vehicleNumber,
    evNeedsLicence: form.evNeedsLicence,
    aadhaarLast4: form.aadhaarLast4,
    pan: form.pan,
    licenceNumber: form.licenceNumber,
    licenceExpiry: form.licenceExpiry,
    insuranceExpiry: form.insuranceExpiry,
    backgroundCheckConsent: form.backgroundCheckConsent,
    payout: {
      bank: bank ? { holderName: form.bankHolder, bankName: form.bankName, ifsc: form.ifsc, accLast4: form.accLast4 } : undefined,
      upiVpa: form.upiVpa || undefined,
    },
    agreements: { terms: form.terms, earnings: form.earnings, dataProcessing: form.dataProcessing },
  };
}

/** The first problem at this step or an earlier one, or null when the step is fine. Problems in later steps are not shown yet. */
export function problemUpTo(step: StepId, form: RiderForm): { field: string; error: string; step: StepId } | null {
  const parsed = parseRiderApplication(buildBody(form));
  if (parsed.ok) return null;
  const at = stepForField(parsed.field);
  return STEPS.findIndex((s) => s.id === at) <= STEPS.findIndex((s) => s.id === step) ? { field: parsed.field, error: parsed.error, step: at } : null;
}

export const licenceRequiredForForm = (form: RiderForm): boolean => (form.vehicleType ? licenceRequiredFor(form.vehicleType as VehicleType, form.evNeedsLicence) : true);
export const requiredKeysForForm = (form: RiderForm): DocKey[] => requiredDocKeys(licenceRequiredForForm(form));

/** The form from the saved application (Edit and resubmit). The PAN is never returned, and the account number and IFSC come back masked, so they are re-entered. */
export function formFromApplication(a: RiderApplicationView): RiderForm {
  return {
    ...EMPTY_FORM,
    mobile: a.contactNumber.replace(/^\+91/, ""),
    city: a.city,
    pincode: a.pincode,
    extraPincodes: a.servicePincodes.filter((p) => p !== a.pincode),
    referralCode: a.referralCode ?? "",
    fullName: a.fullName,
    dateOfBirth: a.dateOfBirth,
    gender: a.gender ?? "",
    streetAddress: a.streetAddress,
    state: a.state,
    ecName: a.emergencyContact.name,
    ecMobile: a.emergencyContact.contactNumber.replace(/^\+91/, ""),
    vehicleType: a.vehicleType,
    vehicleMake: a.vehicleMake,
    vehicleModel: a.vehicleModel,
    fuelType: a.fuelType === "NONE" || a.fuelType === "ELECTRIC" ? "PETROL" : a.fuelType,
    vehicleNumber: a.vehicleNumber ?? "",
    evNeedsLicence: a.evNeedsLicence,
    aadhaarLast4: a.aadhaarLast4,
    licenceNumber: a.licenceNumber ?? "",
    licenceExpiry: a.licenceExpiry ?? "",
    insuranceExpiry: a.insuranceExpiry ?? "",
    backgroundCheckConsent: a.backgroundCheckConsent,
    bankHolder: a.payout.holderName ?? "",
    bankName: a.payout.bankName ?? "",
    upiVpa: a.payout.upiVpa ?? "",
  };
}

/** What a browser draft may keep: never the PAN, the IFSC or the account digits. */
export function draftable(form: RiderForm): Partial<RiderForm> {
  const { pan: _pan, ifsc: _ifsc, accLast4: _acc, ...rest } = form;
  void _pan; void _ifsc; void _acc;
  return rest;
}
