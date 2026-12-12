import { NextRequest } from "next/server";
import { json, limitByIp } from "@/lib/shop/server";
import { loadInvoice } from "@/lib/shop/invoiceStore";
import { verifyInvoiceLink } from "@/lib/shop/invoiceLink";
import { renderInvoicePdf } from "@/lib/shop/invoicePdf";
import { internalSecret } from "@/lib/shop/refunds";

export const dynamic = "force-dynamic";

// The invoice PDF for a signed link made by POST /api/shop/orders/{id}/invoice-link. No sign-in: the signature and the 7-day
// expiry are the check, and the link names one order only. Served as a download, never cached.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ipLimited = limitByIp(req, "invoice-pdf", 60);
  if (ipLimited) return ipLimited;
  const secret = internalSecret();
  if (!secret) return json({ ok: false, error: "Invoice links are not set up yet." }, 503);
  const { id } = await params;
  const q = req.nextUrl.searchParams;
  const verdict = verifyInvoiceLink(secret, id, q.get("exp"), q.get("sig"), Date.now());
  if (!verdict.ok) return json({ ok: false, error: verdict.reason === "EXPIRED" ? "This invoice link has expired. Open the order in the GlowVai app to get a new one." : "This invoice link is not valid." }, verdict.reason === "EXPIRED" ? 410 : 403);
  const { invoice } = await loadInvoice(id, null);
  if (!invoice) return json({ ok: false, error: "Invoice not found." }, 404);
  const bytes = renderInvoicePdf(invoice);
  return new Response(bytes as unknown as BodyInit, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="GlowVai-invoice-${id}.pdf"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}
