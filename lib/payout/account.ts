// A vendor's or rider's own payout details (December 2026). They add them in their app; the GlowVai team reads the full
// details on the admin side to pay. The full account number lives only in the server-only `payoutAccounts` collection:
// apps and websites get the last 4 digits and a masked IFSC, nothing more. The application document keeps the same masked
// values the older screens already read (`bank` for a store, `payout` for a rider).
import { IFSC_RE, UPI_RE, maskIfscForStorage } from "@/lib/vendor/validation";

export type PayoutRole = "vendor" | "rider";

export interface PayoutInput {
  holderName: string;
  bankName: string;
  ifsc: string;
  accountNumber: string;
  upiVpa?: string;
}
export type PayoutParsed = { ok: true; value: PayoutInput } | { ok: false; field: string; error: string };

const fail = (field: string, error: string): PayoutParsed => ({ ok: false, field, error });
const clean = (v: unknown, max: number) => (typeof v === "string" || typeof v === "number" ? String(v).trim().replace(/\s+/g, " ").slice(0, max) : "");

/** Bank account (holder, bank, IFSC, number), a UPI id, or both. At least one is required. */
export function parsePayoutAccount(body: unknown): PayoutParsed {
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("body", "Enter your payout details.");
  const b = body as Record<string, unknown>;
  const upi = clean(b.upiVpa, 100);
  const accountNumber = clean(b.accountNumber, 30).replace(/[\s-]/g, "");
  const wantsBank = accountNumber !== "" || clean(b.ifsc, 20) !== "" || clean(b.bankName, 120) !== "";
  if (!wantsBank && upi === "") return fail("body", "Add a bank account or a UPI ID so GlowVai can pay you.");
  if (upi !== "" && !UPI_RE.test(upi)) return fail("upiVpa", "Enter a valid UPI ID (for example name@okhdfc).");

  const holderName = clean(b.holderName, 120);
  if (holderName.length < 2) return fail("holderName", "Enter the account holder's name.");
  if (!wantsBank) return { ok: true, value: { holderName, bankName: "", ifsc: "", accountNumber: "", upiVpa: upi } };

  const bankName = clean(b.bankName, 120);
  if (bankName.length < 2) return fail("bankName", "Enter the bank name.");
  const ifsc = clean(b.ifsc, 20).toUpperCase().replace(/\s+/g, "");
  if (!IFSC_RE.test(ifsc)) return fail("ifsc", "Enter a valid 11-character IFSC (for example HDFC0001234).");
  if (!/^\d{9,18}$/.test(accountNumber)) return fail("accountNumber", "Enter your account number (9 to 18 digits).");
  const value: PayoutInput = { holderName, bankName, ifsc, accountNumber };
  if (upi !== "") value.upiVpa = upi;
  return { ok: true, value };
}

export interface PayoutView {
  holderName: string;
  bankName: string;
  ifscMasked: string;
  accLast4: string;
  upiVpa?: string;
}

/** What the apps and websites may see. */
export function payoutView(p: PayoutInput): PayoutView {
  const v: PayoutView = {
    holderName: p.holderName,
    bankName: p.bankName,
    ifscMasked: p.ifsc ? maskIfscForStorage(p.ifsc) : "",
    accLast4: p.accountNumber ? p.accountNumber.slice(-4) : "",
  };
  if (p.upiVpa) v.upiVpa = p.upiVpa;
  return v;
}

/** The masked values saved on the application document, in the shape that role's older screens already read. */
export function applicationPatch(role: PayoutRole, p: PayoutInput, now: number): Record<string, unknown> {
  const masked = {
    holderName: p.holderName,
    bankName: p.bankName,
    ifsc: p.ifsc ? maskIfscForStorage(p.ifsc) : "",
    accLast4: p.accountNumber ? p.accountNumber.slice(-4) : "",
    ...(p.upiVpa ? { upiVpa: p.upiVpa } : {}),
  };
  if (role === "vendor") return { bank: masked, updatedAt: now };
  return { payout: { ...(p.accountNumber ? { bank: masked } : {}), ...(p.upiVpa ? { upiVpa: p.upiVpa } : {}) }, updatedAt: now };
}

export const payoutDocId = (role: PayoutRole, uid: string) => `${role}_${uid}`;
