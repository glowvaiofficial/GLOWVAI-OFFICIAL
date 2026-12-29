import { db } from "@/lib/shop/server";
import { VendorError, invalid } from "@/lib/vendor/errors";
import { perHour, perMinute, preflight, readJson, vendorRoute } from "@/lib/vendor/http";
import { decideVendorReply } from "@/lib/vendor/supportReply";
import { validateCustomerReply } from "@/lib/shop/support";

export const dynamic = "force-dynamic";

const TICKET_ID = /^TKT-[A-Za-z0-9-]{1,60}$/;

// Adds the store's reply to one of its own tickets. The admin panel shows it in the same conversation.
export const POST = vendorRoute({ route: "support-reply", ip: perMinute(10), user: perHour(10), shared: true }, async ({ req, me }) => {
  const body = (await readJson(req)) as Record<string, unknown> | null;
  const ticketId = typeof body?.ticketId === "string" ? body.ticketId : "";
  if (!TICKET_ID.test(ticketId)) throw new VendorError("NOT_FOUND", 404);
  const checked = validateCustomerReply(body?.text);
  if (!checked.ok) throw invalid(checked.error, { field: "text" });

  const ref = db().collection("admin_tickets").doc(ticketId);
  // Read and write in one transaction, so a staff reply made at the same moment is not overwritten.
  const d = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const out = decideVendorReply(snap.exists ? (snap.data() as Record<string, unknown>) : undefined, me.applicationId, checked.text, new Date().toISOString());
    if (out.ok) tx.update(ref, { messages: out.messages, status: out.status, updatedAt: out.message.at });
    return out;
  });
  if (!d.ok) {
    if (d.reason === "missing") throw new VendorError("NOT_FOUND", 404);
    throw invalid(d.reason === "full" ? "This ticket has reached its message limit. Open a new ticket." : "This ticket is closed. Open a new ticket if you still need help.", { field: "text" });
  }
  return { message: { at: d.message.at, kind: d.message.kind, text: d.message.text }, status: d.status };
});

export const OPTIONS = preflight;
