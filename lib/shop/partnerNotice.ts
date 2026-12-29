// Fixed-text messages to a store or a rider about their own account: the application, support answers, requests, issues.
// The caller (the admin console) sends only who, which message and an id: never any words, so nothing private or invented can
// reach a lock screen. Pure rules; the sending is in ./partnerNoticeSend.ts.
import { createHash } from "node:crypto";

type Text = { title: string; body: string };

export const VENDOR_NOTICE: Record<string, Text> = {
  application_approved: { title: "Your store is approved", body: "GlowVai approved your store. Open the app to add stock and go online." },
  application_rejected: { title: "Your application was not approved", body: "Open the app to read the reason and what you can do." },
  documents_requested: { title: "GlowVai needs a document", body: "Open the app to see which document to send." },
  kyc_failed: { title: "Your details could not be verified", body: "Open the app to read what is wrong." },
  store_suspended: { title: "Your store is suspended", body: "Your store gets no new orders. Open the app to read the reason." },
  store_paused: { title: "Your store is paused by GlowVai", body: "Your store gets no new orders for now. Open the app to read the reason." },
  store_active: { title: "Your store is active again", body: "Open the app and go online to get orders." },
  support_reply: { title: "GlowVai replied", body: "Our team answered your support ticket. Open Help to read it." },
  product_request: { title: "Update on your product request", body: "Open Product requests to see the answer." },
  change_request: { title: "Update on your correction", body: "GlowVai answered your request to correct a product." },
};

export const RIDER_NOTICE: Record<string, Text> = {
  application_approved: { title: "You are approved", body: "You can deliver with GlowVai now. Open the app and go online." },
  application_rejected: { title: "Your application was not approved", body: "Open the app to read the reason and what you can do." },
  documents_requested: { title: "GlowVai needs a document", body: "Open the app to see which document to send." },
  document_rejected: { title: "A document was not accepted", body: "Open Documents to read the reason and send it again." },
  kyc_failed: { title: "Your details could not be verified", body: "Open the app to read what is wrong." },
  account_suspended: { title: "Your account is suspended", body: "You get no new deliveries. Open the app to read the reason." },
  account_active: { title: "Your account is active again", body: "Open the app and go online to get deliveries." },
  issue_resolved: { title: "GlowVai answered your report", body: "Open Help to read the answer." },
};

export interface PartnerNotice {
  role: "vendor" | "rider";
  id: string;
  type: string;
  /** Names the event, so that it is sent once (a request id, a decision time). */
  key: string;
  text: Text;
}

const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const KEY_RE = /^[A-Za-z0-9_:.-]{1,160}$/;

export function parsePartnerNotice(raw: unknown): { ok: true; value: PartnerNotice } | { ok: false; error: string } {
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (b.role !== "vendor" && b.role !== "rider") return { ok: false, error: "role must be vendor or rider." };
  if (typeof b.id !== "string" || !ID_RE.test(b.id)) return { ok: false, error: "id is missing or invalid." };
  if (typeof b.key !== "string" || !KEY_RE.test(b.key)) return { ok: false, error: "key is missing or invalid." };
  const list = b.role === "vendor" ? VENDOR_NOTICE : RIDER_NOTICE;
  if (typeof b.type !== "string" || !Object.hasOwn(list, b.type)) return { ok: false, error: "type is not a known message." };
  return { ok: true, value: { role: b.role, id: b.id, type: b.type, key: b.key, text: list[b.type] } };
}

export const partnerNoticeId = (n: Pick<PartnerNotice, "role" | "id" | "type" | "key">): string => createHash("sha256").update(`${n.role}\n${n.id}\n${n.type}\n${n.key}`, "utf8").digest("hex");
