// Brand master: catalogBrands/{slug}. Pure helpers, no database. Admin approves/rejects; vendors can only cause a PENDING doc
// to be created (product-requests route). Only APPROVED names are listed in the wizard's brand picker.
import { normalizeBrand } from "./matchKey";

export const BRAND_STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;
export type BrandStatus = (typeof BRAND_STATUSES)[number];
export const BRAND_COLLECTION = "catalogBrands";

/** Doc id: the normalised brand key (matchKey rules) as lowercase alphanumerics joined by hyphens. "" when nothing usable remains. */
export function brandSlug(name: unknown): string {
  return normalizeBrand(name).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** Key used to compare brand names (same as the doc id), so "L'Oreal", "loreal" and "LOREAL " are the same brand. */
export const brandKeyOf = brandSlug;

/** A brand is known when a published product carries it or an APPROVED catalogBrands doc has it. Pending/rejected names are not passed in. */
export function isKnownBrand(name: unknown, approvedNames: Iterable<unknown>, publishedBrandNames: Iterable<unknown>): boolean {
  const key = brandSlug(name);
  if (!key) return false;
  for (const list of [approvedNames, publishedBrandNames]) for (const n of list) if (brandSlug(n) === key) return true;
  return false;
}

export interface PendingBrandDoc {
  name: string;
  nameKey: string;
  status: "PENDING";
  requestedByVendorId?: string;
  requestId?: string;
  createdAt: number;
  decidedAt: null;
  decidedBy: null;
  decisionNote: null;
}

export function buildPendingBrandDoc(input: { name: string; vendorId?: string; requestId?: string; now: number }): PendingBrandDoc {
  const name = input.name.trim().replace(/\s+/g, " ").slice(0, 80);
  return {
    name,
    nameKey: brandSlug(name),
    status: "PENDING",
    ...(input.vendorId ? { requestedByVendorId: input.vendorId } : {}),
    ...(input.requestId ? { requestId: input.requestId } : {}),
    createdAt: input.now,
    decidedAt: null,
    decidedBy: null,
    decisionNote: null,
  };
}

/** Names of APPROVED brand docs, for the options route. */
export function approvedBrandNames(docs: ReadonlyArray<Record<string, unknown>>): string[] {
  return docs.filter((d) => d.status === "APPROVED" && typeof d.name === "string").map((d) => d.name as string);
}

export type BrandGate = { action: "KNOWN" } | { action: "CREATE_PENDING"; slug: string } | { action: "PENDING_EXISTS"; slug: string } | { action: "REJECTED"; slug: string };

/** Decides what a product request does about its brand. `existingStatus` is the status of catalogBrands/{slug}, or null when absent. */
export function brandGate(name: string, existingStatus: unknown, publishedKnown: boolean): BrandGate {
  const slug = brandSlug(name);
  if (!slug) return { action: "KNOWN" };
  if (existingStatus === "APPROVED") return { action: "KNOWN" };
  if (publishedKnown) return { action: "KNOWN" };
  if (existingStatus === "REJECTED") return { action: "REJECTED", slug };
  if (existingStatus === "PENDING") return { action: "PENDING_EXISTS", slug };
  return { action: "CREATE_PENDING", slug };
}
