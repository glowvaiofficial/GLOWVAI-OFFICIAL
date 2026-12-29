// A store's reply on its own support ticket: the customer's reply rules, checked against the store that opened it. Pure.
import { canCustomerReply, decideCustomerReply } from "../shop/support";

type Doc = Record<string, unknown>;
export type VendorReply =
  | { ok: false; reason: "missing" | "closed" | "full" }
  | { ok: true; status: string; messages: unknown[]; message: { at: string; actor: string; kind: string; text: string } };

export function decideVendorReply(ticket: Doc | undefined, applicationId: string, text: string, at: string): VendorReply {
  if (!ticket || !applicationId || ticket.vendorId !== applicationId || ticket.customerId) return { ok: false, reason: "missing" };
  const d = decideCustomerReply({ ...ticket, customerId: applicationId }, applicationId, text, at);
  if (d.code !== 200) return { ok: false, reason: d.code === 404 ? "missing" : d.reason === "full" ? "full" : "closed" };
  const message = { at, actor: "Store", kind: "CUSTOMER", text };
  return { ok: true, status: d.status, messages: [...(Array.isArray(ticket.messages) ? ticket.messages : []), message], message };
}

export const vendorMayReply = (status: unknown): boolean => canCustomerReply(typeof status === "string" ? status : "OPEN");
