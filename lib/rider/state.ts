// A rider's effective state: the application they submitted (riderApplications/RAPP-{uid}, written by this server), with the
// GlowVai team's decisions on top (admin_riders/RAPP-{uid}, written by the admin panel). Pure functions only.
// Same overlay fields as the vendor review: applicationStatus, operationalStatus, history, documents, overlayUpdatedAt.
import { decisionAt, toMs } from "../vendor/state";
import { VEHICLE_LABEL, applicationIdFor, summaryOf, type DocSummary, type VehicleType } from "./application";

type Doc = Record<string, unknown>;

export type RiderStateName = "NO_APPLICATION" | "SUBMITTED" | "UNDER_REVIEW" | "DOCUMENTS_REQUESTED" | "REJECTED" | "APPROVED" | "SUSPENDED";

export interface RiderApplicationView {
  fullName: string;
  contactNumber: string;
  email: string;
  dateOfBirth: string;
  gender?: string;
  streetAddress: string;
  city: string;
  state: string;
  pincode: string;
  servicePincodes: string[];
  referralCode?: string;
  emergencyContact: { name: string; contactNumber: string };
  vehicleType: string;
  vehicleMake: string;
  vehicleModel: string;
  fuelType: string;
  vehicleNumber?: string;
  licenceRequired: boolean;
  evNeedsLicence: boolean;
  licenceNumber?: string;
  licenceExpiry?: string;
  insuranceExpiry?: string;
  aadhaarLast4: string;
  panLast4: string;
  backgroundCheckConsent: boolean;
  payout: { bankName?: string; holderName?: string; ifscMasked?: string; accLast4?: string; upiVpa?: string };
  agreementsAcceptedAt: number;
  submittedAt: number;
  updatedAt: number;
  documents: DocSummary[];
}

/** The team's verdict on one uploaded document. */
export interface DocReview {
  status: "APPROVED" | "REJECTED" | "MISSING";
  reason?: string;
}

export interface RiderMe {
  applicationId: string;
  state: RiderStateName;
  /** Approved and not suspended: may go on duty and take deliveries. */
  canDeliver: boolean;
  reason?: string;
  requestedDocuments?: string[];
  /** Per-document verdicts from the team (approved, rejected with a reason, requested again), by document key. */
  documentReviews: Record<string, DocReview>;
  application: RiderApplicationView | null;
  /** Uploaded documents (no file content), also before the application is sent. */
  documents: DocSummary[];
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function latestReason(overlay: Doc, event?: RegExp): string | undefined {
  let bestAt = -1;
  let best: string | undefined;
  for (const raw of arr(overlay.history)) {
    const h = (raw ?? {}) as Doc;
    const reason = str(h.reason).trim();
    if (!reason || (event && !event.test(str(h.event)))) continue;
    const at = toMs(h.at);
    if (at >= bestAt) {
      bestAt = at;
      best = reason;
    }
  }
  return best;
}

export interface StateResult {
  state: RiderStateName;
  canDeliver: boolean;
  reason?: string;
  requestedDocuments?: string[];
}

export function riderStateOf(app: Doc | null, overlay: Doc | null): StateResult {
  // A draft holds only uploaded documents (the rider uploads them before sending the form): it is not an application yet.
  if (!app || app.draft === true) return { state: "NO_APPLICATION", canDeliver: false };
  const o = overlay ?? {};
  const applicationStatus = str(o.applicationStatus).toUpperCase();
  const operationalStatus = str(o.operationalStatus).toUpperCase();
  const approved = applicationStatus === "APPROVED";

  if (operationalStatus === "SUSPENDED") {
    const reason = latestReason(o, /suspended$/i) ?? latestReason(o);
    return { state: "SUSPENDED", canDeliver: false, ...(reason ? { reason } : {}) };
  }
  if (approved) return { state: "APPROVED", canDeliver: true };

  if (applicationStatus === "REJECTED" || applicationStatus === "DOCUMENTS_REQUESTED") {
    // A resubmission made after the team's last change goes back to the queue.
    const resubmittedAt = num(app.resubmittedAt) ?? 0;
    if (resubmittedAt && resubmittedAt > decisionAt(o)) return { state: "SUBMITTED", canDeliver: false };
    const result: StateResult = { state: applicationStatus as RiderStateName, canDeliver: false };
    const reason = latestReason(o);
    if (reason) result.reason = reason;
    if (applicationStatus === "DOCUMENTS_REQUESTED") {
      result.requestedDocuments = arr(o.documents)
        .map((d) => (d ?? {}) as Doc)
        .filter((d) => ["MISSING", "REJECTED"].includes(str(d.status).toUpperCase()) && str(d.name))
        .map((d) => str(d.name));
    }
    return result;
  }
  if (applicationStatus === "UNDER_REVIEW") {
    const reason = str(o.kycStatus).toUpperCase() === "FAILED" ? latestReason(o, /^KYC failed/i) : undefined;
    return { state: "UNDER_REVIEW", canDeliver: false, ...(reason ? { reason } : {}) };
  }
  return { state: "SUBMITTED", canDeliver: false };
}

/** States in which the rider may (re)submit the application. */
export const EDITABLE_STATES: readonly RiderStateName[] = ["NO_APPLICATION", "SUBMITTED", "DOCUMENTS_REQUESTED", "REJECTED"];

/** IFSC with the branch part hidden. Already masked values pass through. */
const maskIfsc = (ifsc: string) => (ifsc.length < 7 ? (ifsc ? "•".repeat(ifsc.length) : "") : `${ifsc.slice(0, 5)}••••${ifsc.slice(-2)}`);

function view(app: Doc): RiderApplicationView {
  const ec = (app.emergencyContact ?? {}) as Doc;
  const payout = (app.payout ?? {}) as Doc;
  const bank = (payout.bank ?? null) as Doc | null;
  const ag = (app.agreements ?? {}) as Doc;
  const v: RiderApplicationView = {
    fullName: str(app.fullName),
    contactNumber: str(app.contactNumber),
    email: str(app.email),
    dateOfBirth: str(app.dateOfBirth),
    streetAddress: str(app.streetAddress),
    city: str(app.city),
    state: str(app.state),
    pincode: str(app.pincode),
    servicePincodes: arr(app.servicePincodes).map(str).filter(Boolean),
    emergencyContact: { name: str(ec.name), contactNumber: str(ec.contactNumber) },
    vehicleType: str(app.vehicleType),
    vehicleMake: str(app.vehicleMake),
    vehicleModel: str(app.vehicleModel),
    fuelType: str(app.fuelType),
    licenceRequired: app.licenceRequired !== false,
    evNeedsLicence: app.evNeedsLicence !== false,
    aadhaarLast4: str(app.aadhaarLast4).slice(-4),
    panLast4: str(app.panLast4).slice(-4),
    backgroundCheckConsent: app.backgroundCheckConsent === true,
    payout: {},
    agreementsAcceptedAt: num(ag.acceptedAt) ?? 0,
    submittedAt: num(app.submittedAt) ?? 0,
    updatedAt: num(app.updatedAt) ?? 0,
    documents: summaryOf(app),
  };
  if (str(app.gender)) v.gender = str(app.gender);
  if (str(app.referralCode)) v.referralCode = str(app.referralCode);
  if (str(app.vehicleNumber)) v.vehicleNumber = str(app.vehicleNumber);
  if (str(app.licenceNumber)) v.licenceNumber = str(app.licenceNumber);
  if (str(app.licenceExpiry)) v.licenceExpiry = str(app.licenceExpiry);
  if (str(app.insuranceExpiry)) v.insuranceExpiry = str(app.insuranceExpiry);
  if (bank) {
    v.payout.holderName = str(bank.holderName);
    v.payout.bankName = str(bank.bankName);
    v.payout.ifscMasked = maskIfsc(str(bank.ifsc));
    v.payout.accLast4 = str(bank.accLast4).slice(-4);
  }
  if (str(payout.upiVpa)) v.payout.upiVpa = str(payout.upiVpa);
  return v;
}

/** The team's per-document verdicts, keyed by document key. Unknown statuses are ignored. */
export function documentReviewsOf(overlay: Doc | null): Record<string, DocReview> {
  const out: Record<string, DocReview> = {};
  for (const raw of arr(overlay?.documents)) {
    const d = (raw ?? {}) as Doc;
    const key = str(d.key);
    const status = str(d.status).toUpperCase();
    if (!key || !["APPROVED", "REJECTED", "MISSING"].includes(status)) continue;
    out[key] = { status: status as DocReview["status"], ...(str(d.reason) ? { reason: str(d.reason) } : {}) };
  }
  return out;
}

export function toRiderMe(uid: string, app: Doc | null, overlay: Doc | null): RiderMe {
  const s = riderStateOf(app, overlay);
  const me: RiderMe = { applicationId: applicationIdFor(uid), state: s.state, canDeliver: s.canDeliver, documentReviews: documentReviewsOf(overlay), application: app && app.draft !== true ? view(app) : null, documents: summaryOf(app) };
  if (s.reason) me.reason = s.reason;
  if (s.requestedDocuments) me.requestedDocuments = s.requestedDocuments;
  return me;
}

/** The `vehicle` label the duty screens show. */
export const vehicleLabelOf = (type: string): string => VEHICLE_LABEL[type as VehicleType] ?? type;
