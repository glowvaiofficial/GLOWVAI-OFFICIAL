// The number behind the customer's "Call rider" button. The partner record keeps only the last four digits, so the full number
// is the contact number on the rider's own application. Asked for only while the customer's own order is out for delivery.
import type { Doc } from "./orderState";

export async function riderPhoneFor(partner: Doc | null, application: (id: string) => Promise<Doc | null>): Promise<unknown> {
  if (!partner) return null;
  if (partner.phone) return partner.phone;
  const id = typeof partner.applicationId === "string" ? partner.applicationId : "";
  if (!/^[\w-]{1,160}$/.test(id)) return null;
  // No number hides the button; it must never break the tracking answer.
  const app = await application(id).catch(() => null);
  return app?.contactNumber ?? null;
}
