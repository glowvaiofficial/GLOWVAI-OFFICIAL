import test from "node:test";
import assert from "node:assert/strict";
import { buildInvoice, type InvoiceModel } from "../../lib/shop/invoice";
import { invoiceRows, pdfSafe, renderInvoicePdf } from "../../lib/shop/invoicePdf";
import { INVOICE_LINK_TTL_MS, signInvoiceLink, verifyInvoiceLink } from "../../lib/shop/invoiceLink";

const model = (extra: Partial<InvoiceModel> = {}): InvoiceModel => ({
  orderNumber: "GV-261212-AB12CD",
  orderDate: "12 Dec 2026",
  deliveredDate: "12 Dec 2026",
  seller: { name: "GlowVai", legalName: "GlowVai Pvt (test)" },
  buyer: { name: "Test Buyer", address: "MIG-II-146, MVP Colony, Visakhapatnam, 530017" },
  buyerGstin: null,
  lines: [{ title: "Ayurvedic Nourishing Face Cream (30 g)", brand: "Roop Mantra", quantity: 2, unitPrice: 125, lineTotal: 250 }],
  totals: { subtotal: 250, discount: 0, deliveryFee: 29, tip: 0, taxes: null, beautyProtection: 0, bharosaFee: 0, packagingFee: 0, handlingFee: 0, coinsRedeemed: 0, moneyUsed: 0, grandTotal: 279 },
  totalsAddUp: true,
  payment: { method: "Cash on delivery", transactionId: "COD-1" },
  ...extra,
});

test("the PDF is a well-formed file: header, objects at the recorded offsets, trailer", () => {
  const bytes = renderInvoicePdf(model());
  const text = Buffer.from(bytes).toString("latin1");
  assert.ok(text.startsWith("%PDF-1.4"));
  assert.ok(text.trimEnd().endsWith("%%EOF"));
  const start = Number(/startxref\n(\d+)/.exec(text)![1]);
  assert.equal(text.slice(start, start + 4), "xref");
  // every xref entry points at "N 0 obj"
  const entries = [...text.slice(start).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1]));
  entries.forEach((off, i) => assert.equal(text.slice(off, off + `${i + 1} 0 obj`.length), `${i + 1} 0 obj`));
  assert.match(text, /GV-261212-AB12CD/);
  assert.match(text, /Rs\. 279\.00/);
});
test("a long invoice flows onto more pages and every page is numbered", () => {
  const lines = Array.from({ length: 80 }, (_, i) => ({ title: `Item ${i}`, brand: "B", quantity: 1, unitPrice: 10, lineTotal: 10 }));
  const text = Buffer.from(renderInvoicePdf(model({ lines }))).toString("latin1");
  const pages = (text.match(/\/Type \/Page /g) ?? []).length;
  assert.ok(pages >= 2);
  assert.match(text, new RegExp(`Page ${pages} of ${pages}`));
});
test("text Helvetica cannot draw is replaced, brackets cannot break the file", () => {
  assert.equal(pdfSafe("\u20B91,234 \u2014 caf\u00E9"), "Rs. 1,234 - caf?");
  const text = Buffer.from(renderInvoicePdf(model({ buyer: { name: "A (B) \\ C", address: "x" } }))).toString("latin1");
  assert.ok(text.includes("A \\(B\\) \\\\ C"));
});
test("the PDF says tax invoice only with a GST number", () => {
  assert.equal(invoiceRows(model())[0].text, "INVOICE");
  assert.equal(invoiceRows(model({ seller: { name: "GlowVai", gstin: "37ABCDE1234F1Z5" } }))[0].text, "TAX INVOICE");
});

test("rows show discount, coins and fees only when they exist", () => {
  const rows = invoiceRows(model({ totals: { ...model().totals, discount: 20, coinsRedeemed: 5, bharosaFee: 0, packagingFee: 3 } })).map((r) => r.text);
  assert.ok(rows.includes("Discount") && rows.includes("Coins redeemed") && rows.includes("Packaging fee"));
  assert.ok(!invoiceRows(model()).some((r) => r.text === "Handling fee"));
});
test("signed links: valid, wrong order, tampered, expired", () => {
  const now = 1_000_000;
  const { exp, sig } = signInvoiceLink("a-long-enough-secret-for-tests-12345", "GV-1", now);
  assert.equal(exp, now + INVOICE_LINK_TTL_MS);
  assert.deepEqual(verifyInvoiceLink("a-long-enough-secret-for-tests-12345", "GV-1", exp, sig, now + 1000), { ok: true });
  assert.deepEqual(verifyInvoiceLink("a-long-enough-secret-for-tests-12345", "GV-2", exp, sig, now + 1000), { ok: false, reason: "INVALID" });
  assert.deepEqual(verifyInvoiceLink("a-long-enough-secret-for-tests-12345", "GV-1", exp + 5, sig, now + 1000), { ok: false, reason: "INVALID" });
  assert.deepEqual(verifyInvoiceLink("another-secret-another-secret-123456", "GV-1", exp, sig, now + 1000), { ok: false, reason: "INVALID" });
  assert.deepEqual(verifyInvoiceLink("a-long-enough-secret-for-tests-12345", "GV-1", exp, sig, exp + 1), { ok: false, reason: "EXPIRED" });
  assert.deepEqual(verifyInvoiceLink("a-long-enough-secret-for-tests-12345", "GV-1", "x", "short", now), { ok: false, reason: "INVALID" });
});
