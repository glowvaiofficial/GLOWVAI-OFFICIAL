// A vendor's effective state: the application they submitted (vendorApplications/VAPP-{uid}, written by this server),
// with the GlowVai team's decisions on top (admin_vendors/VAPP-{uid}, written by the admin panel). Pure functions only.

import { summaryOf } from "./documents";
import { isAreaOpen, type AreaRow } from "../shop/serviceAreas";

type Doc = Record<string, unknown>;

export type VendorStateName =
  | "NO_APPLICATION"
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "DOCUMENTS_REQUESTED"
  | "REJECTED"
  | "APPROVED_ACTIVE"
  | "APPROVED_PAUSED"
  | "SUSPENDED";

export interface VendorApplicationView {
  storeName: string;
  ownerName: string;
  contactNumber: string;
  email: string;
  gstNumber?: string;
  businessRegistrationNumber?: string;
  streetAddress: string;
  city: string;
  state: string;
  pincode: string;
  /** The store's map pin (vendorApplications.coordinates), when set. */
  coordinates?: { latitude: number; longitude: number };
  servicePincodes: string[];
  /** Set by the GlowVai team on the admin side; these win over the store's own values, so the store cannot edit them. */
  teamSet?: { pincodes: boolean; hours: boolean };
  operatingHours: { openTime: string; closeTime: string; isOpenToday: boolean };
  categories: string[];
  panLast4?: string;
  bank?: { holderName: string; bankName: string; ifscMasked: string; accLast4: string; upiVpa?: string };
  submittedAt: number;
  updatedAt: number;
  /** Uploaded KYC documents (no file content). */
  documents: { key: string; name: string; mime: string; size: number; uploadedAt: number }[];
  /** Set while the store is closed with a reason. */
  pauseReason?: string;
}

export interface VendorMe {
  applicationId: string;
  state: VendorStateName;
  canOperate: boolean;
  isOnline: boolean;
  lastSeenAt: number | null;
  reason?: string;
  requestedDocuments?: string[];
  application: VendorApplicationView | null;
}

/** What order dispatch needs to know about a vendor. */
export interface OperatingVendor {
  uid: string;
  applicationId: string;
  storeName: string;
  canOperate: boolean;
  /** applicationStatus APPROVED, even when paused: may see own orders and edit stock. */
  approved: boolean;
  /** The team suspended this store. It keeps `approved` (it may still read its own orders) but may not change stock or ask for products. */
  suspended?: boolean;
  isOnline: boolean;
  lastSeenAt: number | null;
  servicePincodes: string[];
  /**
   * The pincodes of the OPEN admin service areas this store was assigned to (admin vendor profile, "service area").
   * null: the store is not assigned to a configured area, so only servicePincodes decide (as before).
   */
  areaPincodes?: string[] | null;
  /** Opening hours in Indian time (staff-edited ones first). null when the store has none on record. */
  hours?: { openTime: string; closeTime: string; isOpenToday: boolean } | null;
}

export const applicationIdFor = (uid: string) => `VAPP-${uid}`;

const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

// Admin timestamps may be ISO strings or ms numbers.
export function toMs(v: unknown): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v) {
    const n = Date.parse(v);
    return Number.isFinite(n) ? n : 0;
  }
  if (v && typeof v === "object" && typeof (v as { toMillis?: unknown }).toMillis === "function") {
    return (v as { toMillis: () => number }).toMillis();
  }
  return 0;
}

/**
 * When the team last changed this vendor: `overlayUpdatedAt` (ISO, set by the admin panel on every staff change).
 * Older overlays without it fall back to the newest history entry, then the overlay's updatedAt.
 */
export function decisionAt(overlay: Doc): number {
  const stamped = toMs(overlay.overlayUpdatedAt);
  if (stamped) return stamped;
  const latest = arr(overlay.history).reduce<number>((m, h) => Math.max(m, toMs((h as Doc)?.at)), 0);
  return latest || toMs(overlay.updatedAt);
}

/** Newest history entry that carries a reason (the team's note on a rejection or a documents request). */
function latestReason(overlay: Doc): string | undefined {
  let bestAt = -1;
  let bestReason: string | undefined;
  for (const raw of arr(overlay.history)) {
    const h = (raw ?? {}) as Doc;
    const reason = str(h.reason).trim();
    if (!reason) continue;
    const at = toMs(h.at);
    // Later entries win ties: history is appended in order.
    if (at >= bestAt) {
      bestAt = at;
      bestReason = reason;
    }
  }
  return bestReason;
}

export interface StateResult {
  state: VendorStateName;
  canOperate: boolean;
  approved: boolean;
  reason?: string;
  requestedDocuments?: string[];
}

export function vendorStateOf(app: Doc | null, overlay: Doc | null): StateResult {
  if (!app) return { state: "NO_APPLICATION", canOperate: false, approved: false };
  const o = overlay ?? {};
  const applicationStatus = str(o.applicationStatus).toUpperCase();
  const operationalStatus = str(o.operationalStatus).toUpperCase();
  const approved = applicationStatus === "APPROVED";
  const canOperate = approved && operationalStatus === "ACTIVE";

  if (operationalStatus === "SUSPENDED") return { state: "SUSPENDED", canOperate: false, approved };
  if (approved) return { state: canOperate ? "APPROVED_ACTIVE" : "APPROVED_PAUSED", canOperate, approved };

  if (applicationStatus === "REJECTED" || applicationStatus === "DOCUMENTS_REQUESTED") {
    // A resubmission made after the team's last change goes back to the queue (no reason or document list).
    const resubmittedAt = num(app.resubmittedAt) ?? 0;
    if (resubmittedAt && resubmittedAt > decisionAt(o)) return { state: "SUBMITTED", canOperate: false, approved: false };
    const result: StateResult = { state: applicationStatus as VendorStateName, canOperate: false, approved: false };
    const reason = latestReason(o);
    if (reason) result.reason = reason;
    if (applicationStatus === "DOCUMENTS_REQUESTED") {
      result.requestedDocuments = arr(o.documents)
        .map((d) => (d ?? {}) as Doc)
        .filter((d) => str(d.status).toUpperCase() === "MISSING" && str(d.name))
        .map((d) => str(d.name));
    }
    return result;
  }
  if (applicationStatus === "UNDER_REVIEW") return { state: "UNDER_REVIEW", canOperate: false, approved: false };
  // No staff decision yet (or SUBMITTED): the application's own status.
  if (str(app.status).toUpperCase() === "REJECTED") return { state: "REJECTED", canOperate: false, approved: false };
  return { state: "SUBMITTED", canOperate: false, approved: false };
}


// ---- The admin's edit of a vendor's profile (admin_vendors/{id}: serviceArea, hours) reaches the vendor API. ----
const PINCODE = /^\d{6}$/;
const HOURS = /^(\d{2}:\d{2}) to (\d{2}:\d{2})$/;

const tokens = (v: unknown): string[] =>
  str(v)
    .split(/[,;\n]+/)
    .map((t) => t.trim())
    .filter(Boolean);

/**
 * The staff-edited "service area" of a vendor: a list of 6-digit pincodes (they replace the store's own list), or the
 * names of admin service areas (they restrict offers to those areas, see areaPincodesOf). Anything else is ignored.
 */
export function overlayPincodes(overlay: Doc | null | undefined): string[] | null {
  const t = tokens(overlay?.serviceArea).flatMap((x) => x.split(/\s+/)).filter(Boolean);
  return t.length > 0 && t.every((x) => PINCODE.test(x)) ? [...new Set(t)] : null;
}

/** null when the overlay names no configured area; otherwise the pincodes of those areas that are open right now. */
export function areaPincodesOf(overlay: Doc | null | undefined, areas: AreaRow[], now: number): string[] | null {
  if (areas.length === 0 || overlayPincodes(overlay)) return null;
  const names = tokens(overlay?.serviceArea).map((n) => n.toLowerCase());
  const matched = areas.filter((a) => names.includes(a.area.toLowerCase()));
  if (matched.length === 0) return null;
  return [...new Set(matched.filter((a) => isAreaOpen(a, now)).flatMap((a) => a.pincodes))];
}

/** The staff-edited hours ("HH:MM to HH:MM"), or null. */
export function overlayHours(overlay: Doc | null | undefined): { openTime: string; closeTime: string } | null {
  const m = HOURS.exec(str(overlay?.hours).trim());
  return m ? { openTime: m[1], closeTime: m[2] } : null;
}

/** Which of the vendor-editable fields the admin overlay already sets (the overlay wins, so the vendor cannot change them). */
export function teamSetOf(overlay: Doc | null | undefined): { pincodes: boolean; hours: boolean } {
  return { pincodes: overlayPincodes(overlay) !== null, hours: overlayHours(overlay) !== null };
}

/** Application states in which the vendor may (re)submit the application. */
export const EDITABLE_STATES: readonly VendorStateName[] = ["NO_APPLICATION", "SUBMITTED", "DOCUMENTS_REQUESTED", "REJECTED"];

function applicationView(app: Doc, overlay: Doc | null = null): VendorApplicationView {
  const hours: Doc = { ...((app.operatingHours ?? {}) as Doc), ...(overlayHours(overlay) ?? {}) };
  const view: VendorApplicationView = {
    storeName: str(app.storeName),
    ownerName: str(app.ownerName),
    contactNumber: str(app.contactNumber),
    email: str(app.email),
    streetAddress: str(app.streetAddress),
    city: str(app.city),
    state: str(app.state),
    pincode: str(app.pincode),
    servicePincodes: overlayPincodes(overlay) ?? arr(app.servicePincodes).map(str).filter(Boolean),
    operatingHours: { openTime: str(hours.openTime), closeTime: str(hours.closeTime), isOpenToday: hours.isOpenToday !== false },
    categories: arr(app.categories).map(str).filter(Boolean),
    teamSet: teamSetOf(overlay),
    submittedAt: num(app.submittedAt) ?? 0,
    updatedAt: num(app.updatedAt) ?? 0,
    documents: summaryOf(app),
  };
  const pin = ((overlay?.coordinates as Doc | undefined) ?? app.coordinates) as Doc | undefined;
  if (pin && typeof pin.latitude === "number" && typeof pin.longitude === "number") view.coordinates = { latitude: pin.latitude, longitude: pin.longitude };
  if (app.isOnline !== true && str(app.pauseReason)) view.pauseReason = str(app.pauseReason);
  if (str(app.gstNumber)) view.gstNumber = str(app.gstNumber);
  if (str(app.businessRegistrationNumber)) view.businessRegistrationNumber = str(app.businessRegistrationNumber);
  if (str(app.panLast4)) view.panLast4 = str(app.panLast4);
  const bank = app.bank && typeof app.bank === "object" ? (app.bank as Doc) : null;
  if (bank) {
    view.bank = {
      holderName: str(bank.holderName),
      bankName: str(bank.bankName),
      // Stored already masked; mask again in case an older record holds the full code.
      ifscMasked: maskIfsc(str(bank.ifsc)),
      accLast4: str(bank.accLast4).slice(-4),
    };
    if (str(bank.upiVpa)) view.bank.upiVpa = str(bank.upiVpa);
  }
  return view;
}

/** IFSC with the branch part hidden: HDFC0001234 -> HDFC0••••34. Idempotent on an already masked value. */
export function maskIfsc(ifsc: string): string {
  if (ifsc.length < 7) return ifsc ? "•".repeat(ifsc.length) : "";
  return `${ifsc.slice(0, 5)}••••${ifsc.slice(-2)}`;
}

export function toVendorMe(uid: string, app: Doc | null, overlay: Doc | null): VendorMe {
  const s = vendorStateOf(app, overlay);
  const me: VendorMe = {
    applicationId: applicationIdFor(uid),
    state: s.state,
    canOperate: s.canOperate,
    isOnline: app?.isOnline === true,
    lastSeenAt: num(app?.lastSeenAt),
    application: app ? applicationView(app, overlay) : null,
  };
  if (s.reason) me.reason = s.reason;
  if (s.requestedDocuments) me.requestedDocuments = s.requestedDocuments;
  return me;
}

export function operatingVendor(uid: string, app: Doc | null, overlay: Doc | null, areas: AreaRow[] = [], now: number = Date.now()): OperatingVendor {
  const s = vendorStateOf(app, overlay);
  return {
    uid,
    applicationId: applicationIdFor(uid),
    storeName: str(app?.storeName) || "Store",
    canOperate: s.canOperate,
    approved: s.approved,
    suspended: s.state === "SUSPENDED",
    isOnline: app?.isOnline === true,
    lastSeenAt: num(app?.lastSeenAt),
    servicePincodes: overlayPincodes(overlay) ?? arr(app?.servicePincodes).map(str).filter(Boolean),
    areaPincodes: areaPincodesOf(overlay, areas, now),
    hours: hoursOf(app, overlay),
  };
}

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

function hoursOf(app: Doc | null, overlay: Doc | null): OperatingVendor["hours"] {
  const h: Doc = { ...((app?.operatingHours ?? {}) as Doc), ...(overlayHours(overlay) ?? {}) };
  const openTime = str(h.openTime);
  const closeTime = str(h.closeTime);
  if (!CLOCK.test(openTime) || !CLOCK.test(closeTime)) return null;
  return { openTime, closeTime, isOpenToday: h.isOpenToday !== false };
}

/** Is it inside the store's opening hours now (Indian time)? Hours past midnight work. No hours on record: false. */
export function withinHours(hours: OperatingVendor["hours"], now: number): boolean {
  if (!hours || !hours.isOpenToday) return false;
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const open = minutes(hours.openTime);
  const close = minutes(hours.closeTime);
  const at = Math.floor((now + 330 * 60_000) / 60_000) % 1440;
  return open < close ? at >= open && at < close : at >= open || at < close;
}

/** May this store change its stock or ask for new products? Approved (active or paused) and not suspended. */
export const mayManageStore = (v: Pick<OperatingVendor, "approved" | "suspended">): boolean => v.approved && v.suspended !== true;
