// A small, dependency-free PDF writer for the invoice (A4, Helvetica, text only, several pages when needed). Pure: it turns
// the same InvoiceModel the HTML page uses into bytes. Helvetica has no rupee sign, so amounts read "Rs. 1,234.00".
import { invoiceTitle, type InvoiceModel } from "./invoice";

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN = 48;
const LEADING = 15;
const MAX_CHARS = 88;

const money = (n: number): string => `Rs. ${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** WinAnsi-safe text: anything Helvetica cannot draw becomes a plain stand-in. */
export function pdfSafe(text: string): string {
  return text
    .replace(/[\u2212\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u20B9/g, "Rs. ")
    .replace(/[^\x20-\x7E]/g, "?");
}

const esc = (s: string): string => pdfSafe(s).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");

function wrap(text: string, max = MAX_CHARS): string[] {
  const out: string[] = [];
  for (const para of pdfSafe(text).split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      if ((line + " " + word).trim().length > max) {
        if (line) out.push(line);
        line = word.length > max ? word.slice(0, max) : word;
      } else line = (line + " " + word).trim();
    }
    out.push(line);
  }
  return out;
}

interface Row {
  text: string;
  bold?: boolean;
  size?: number;
  gap?: number;
  /** Right-hand text on the same line (amounts). */
  right?: string;
}

/** The invoice as rows of text. */
export function invoiceRows(inv: InvoiceModel): Row[] {
  const rows: Row[] = [];
  const t = inv.totals;
  rows.push({ text: invoiceTitle(inv.seller).toUpperCase(), bold: true, size: 16, gap: 6 });
  rows.push({ text: inv.seller.legalName || inv.seller.name, bold: true, size: 12 });
  for (const l of [inv.seller.address, inv.seller.gstin ? `GSTIN: ${inv.seller.gstin}` : "", inv.seller.pan ? `PAN: ${inv.seller.pan}` : "", inv.seller.email ?? ""].filter(Boolean) as string[]) rows.push({ text: l });
  rows.push({ text: "", gap: 4 });
  rows.push({ text: `Order ${inv.orderNumber}`, bold: true });
  if (inv.orderDate) rows.push({ text: `Order date: ${inv.orderDate}` });
  if (inv.deliveredDate) rows.push({ text: `Delivered: ${inv.deliveredDate}` });
  rows.push({ text: `Payment: ${inv.payment.method}${inv.payment.transactionId ? ` (${inv.payment.transactionId})` : ""}` });
  if (inv.buyer) {
    rows.push({ text: "", gap: 4 });
    rows.push({ text: "Billed to", bold: true });
    if (inv.buyer.name) rows.push({ text: inv.buyer.name });
    if (inv.buyer.address) for (const l of wrap(inv.buyer.address)) rows.push({ text: l });
    if (inv.buyerGstin) rows.push({ text: `GSTIN: ${inv.buyerGstin}` });
  }
  rows.push({ text: "", gap: 6 });
  rows.push({ text: "Items", bold: true, right: "Amount" });
  for (const l of inv.lines) {
    const title = `${l.title}${l.brand ? ` (${l.brand})` : ""}`;
    const lines = wrap(title, 60);
    lines.forEach((ln, i) => rows.push({ text: ln, right: i === 0 ? money(l.lineTotal) : undefined }));
    rows.push({ text: `   ${l.quantity} x ${money(l.unitPrice)}`, size: 9 });
  }
  rows.push({ text: "", gap: 6 });
  const add = (label: string, v: number, minus = false) => rows.push({ text: label, right: `${minus ? "-" : ""}${money(v)}` });
  add("Subtotal", t.subtotal);
  if (t.discount > 0) add("Discount", t.discount, true);
  if (t.coinsRedeemed > 0) add("Coins redeemed", t.coinsRedeemed, true);
  if (t.moneyUsed > 0) add("Paid with GlowVai Money", t.moneyUsed, true);
  add("Delivery fee", t.deliveryFee);
  if (t.bharosaFee > 0) add("Glowvai Bharosa fee", t.bharosaFee);
  if (t.packagingFee > 0) add("Packaging fee", t.packagingFee);
  if (t.handlingFee > 0) add("Handling fee", t.handlingFee);
  if (t.beautyProtection > 0) add("Beauty protection", t.beautyProtection);
  if (t.tip > 0) add("Tip for the delivery partner (not a tax)", t.tip);
  if (t.taxes !== null) add("Taxes (as recorded on the order)", t.taxes);
  rows.push({ text: "Total", bold: true, size: 12, right: money(t.grandTotal) });
  if (!inv.totalsAddUp) rows.push({ text: "The total is shown as it was recorded at checkout.", size: 9 });
  rows.push({ text: "", gap: 10 });
  rows.push({ text: "Thank you for shopping with GlowVai.", size: 9 });
  return rows;
}

/** The PDF bytes. */
export function renderInvoicePdf(inv: InvoiceModel): Uint8Array {
  const rows = invoiceRows(inv);
  const perPage = Math.floor((PAGE_H - 2 * MARGIN) / LEADING);
  const pages: Row[][] = [];
  let cur: Row[] = [];
  let used = 0;
  for (const r of rows) {
    const h = 1 + (r.gap ?? 0) / LEADING;
    if (used + h > perPage && cur.length) {
      pages.push(cur);
      cur = [];
      used = 0;
    }
    cur.push(r);
    used += h;
  }
  pages.push(cur);

  const objects: string[] = []; // index i holds object number i+1
  const pageIds: number[] = [];
  // 1 catalog, 2 pages, 3 font regular, 4 font bold, then (page, content) pairs
  objects.push(""); // placeholders for 1 and 2 are set below
  objects.push("");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  pages.forEach((pageRows, pi) => {
    let y = PAGE_H - MARGIN;
    let content = "";
    for (const r of pageRows) {
      y -= r.gap ?? 0;
      const size = r.size ?? 10;
      const font = r.bold ? "/F2" : "/F1";
      if (r.text) content += `BT ${font} ${size} Tf ${MARGIN} ${y} Td (${esc(r.text)}) Tj ET\n`;
      if (r.right) {
        const w = Math.round(pdfSafe(r.right).length * size * 0.52);
        content += `BT ${font} ${size} Tf ${PAGE_W - MARGIN - w} ${y} Td (${esc(r.right)}) Tj ET\n`;
      }
      y -= LEADING;
    }
    content += `BT /F1 8 Tf ${MARGIN} 24 Td (Page ${pi + 1} of ${pages.length}) Tj ET\n`;
    const contentId = objects.length + 2;
    const pageId = objects.length + 1;
    pageIds.push(pageId);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`);
    objects.push(`<< /Length ${content.length} >>\nstream\n${content}endstream`);
  });
  objects[0] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  // Every character is ASCII (pdfSafe), so one byte per character and the offsets above are exact.
  return Uint8Array.from(out, (c) => c.charCodeAt(0));
}
