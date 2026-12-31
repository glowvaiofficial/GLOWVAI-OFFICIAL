// Pure rules for linking a vendor or rider email account to a phone number. No server imports, so they are unit-tested alone.
// The shop's customer account also signs in by phone, so the two are never merged: the partner app keeps its own email
// account and a verified record says "this phone number opens that partner account".
import { createHash } from "node:crypto";

export const PARTNER_ROLES = ["vendor", "rider"] as const;
export type PartnerRole = (typeof PARTNER_ROLES)[number];
export const LINK_COLLECTION = "partnerLinks";
export const E164_IN = /^\+91[6-9]\d{9}$/;

export function partnerRole(input: unknown): PartnerRole | null {
  return input === "vendor" || input === "rider" ? input : null;
}

/** Document id for a phone number and role. A plain hash, so the collection holds no phone numbers. */
export function linkDocId(role: PartnerRole, e164: string): string {
  return `${role}_${createHash("sha256").update(`partner-link:${role}:${e164}`).digest("hex").slice(0, 40)}`;
}

/** "z•••@gmail.com": enough for the owner to recognise the account, not enough to guess the address. */
export function maskEmail(email: string): string {
  const [name = "", domain = ""] = email.split("@");
  if (!name || !domain) return "";
  return `${name.slice(0, 1)}•••@${domain}`;
}

export type LinkDecision = { kind: "link" } | { kind: "already" } | { kind: "taken" };

/** What to do when `uid` asks to link a phone: link it, nothing to do (already linked to this account), or refuse (another account has it). */
export function decideLink(existingPartnerUid: string | undefined, uid: string): LinkDecision {
  if (!existingPartnerUid) return { kind: "link" };
  return existingPartnerUid === uid ? { kind: "already" } : { kind: "taken" };
}

export type SessionDecision =
  | { kind: "switch"; partnerUid: string }
  | { kind: "stay" };

/** After a phone sign-in: switch to the linked email account, unless the phone account is itself that account. */
export function decideSession(existingPartnerUid: string | undefined, phoneUid: string): SessionDecision {
  if (!existingPartnerUid || existingPartnerUid === phoneUid) return { kind: "stay" };
  return { kind: "switch", partnerUid: existingPartnerUid };
}

export type RegisteredAccount = { uid: string; approved: boolean };

/** The one account a proven number may open: approved by the team, and the only account with this number. Two accounts: neither. */
export function pickRegisteredAccount(accounts: RegisteredAccount[]): string | null {
  return accounts.length === 1 && accounts[0].approved ? accounts[0].uid : null;
}

export type NumberHolder = { uid: string; approved: boolean; rejected: boolean; draft: boolean };

/**
 * One number, one store or rider account. True when another account already holds the number, so this application is refused.
 * An unapproved application only typed the number: it cannot keep out the person who proved it by SMS code.
 */
export function numberTaken(others: NumberHolder[], provenBySms: boolean): boolean {
  return others.some((o) => o.approved || (!provenBySms && !o.rejected && !o.draft));
}

export const NUMBER_TAKEN_COPY: Record<PartnerRole, string> = {
  vendor: "This number already belongs to another GlowVai store. Please check it is your own number. If it is yours, sign out and sign in with this number to open that store.",
  rider: "This number already belongs to another GlowVai rider. Please check it is your own number. If it is yours, sign out and sign in with this number to open that account.",
};
