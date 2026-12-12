import { NextRequest } from "next/server";
import { customerFrom, json, limitByIp, limitByUser } from "@/lib/shop/server";
import { loadInvoice } from "@/lib/shop/invoiceStore";
import { signInvoiceLink } from "@/lib/shop/invoiceLink";
import { internalSecret } from "@/lib/shop/refunds";
import { SITE_URL } from "@/lib/site-url";

export const dynamic = "force-dynamic";

// Makes a link to the PDF of the customer's own delivered order, valid for 7 days. The app opens it to download the PDF and
// shares it as a link. Anyone who holds the link can open that one invoice, so it is only made when the customer asks.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ipLimited = limitByIp(req, "invoice-link", 30);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const userLimited = limitByUser(customer.uid, "invoice-link", 20, 60 * 60 * 1000);
  if (userLimited) return userLimited;
  const secret = internalSecret();
  if (!secret) return json({ ok: false, error: "Invoice links are not set up yet." }, 503);
  const { id } = await params;
  const { invoice, found } = await loadInvoice(id, customer.uid);
  if (!found) return json({ ok: false, error: "Order not found." }, 404);
  if (!invoice) return json({ ok: false, error: "An invoice is available once the order is delivered." }, 409);
  const { exp, sig } = signInvoiceLink(secret, id, Date.now());
  const base = (SITE_URL || "https://glowvai.in").replace(/\/+$/, "");
  return json({ ok: true, url: `${base}/api/shop/invoice/${encodeURIComponent(id)}?exp=${exp}&sig=${sig}`, expiresAt: exp });
}
