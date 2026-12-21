// Central catalogue fields added in Stage 2. All are OPTIONAL and additive on `products/{id}`; nothing rewrites existing
// products. A product without `approvalStatus` is treated as APPROVED, so everything live today keeps working.
//
//   barcode            digits only (EAN-8, UPC-A/12, EAN-13, GTIN-14), see normalizeBarcode
//   size               free text as entered ("150 ml", "0.15 L"); compared through normalizeSize
//   variant            shade / flavour / type text for the product's own line (the existing `variants[]` stay as they are)
//   matchKey           catalogMatchKey({brand,name,variant,size}); lets the server find exact duplicates with one query
//   brandKey           normalised brand, lets the server run a bounded "possible match" query that ignores case/punctuation
//   approvalStatus     'APPROVED' | 'PENDING' | 'REJECTED'; only APPROVED + status PUBLISHED products are searchable/attachable
//   createdByVendorId  uid of the vendor whose request created the product (audit only, never shown to other vendors)
import { isLiveStatus } from "./liveStatus";

export const APPROVAL_STATUSES = ["APPROVED", "PENDING", "REJECTED"] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export interface CatalogFields {
  barcode?: string;
  size?: string;
  variant?: string;
  matchKey?: string;
  brandKey?: string;
  approvalStatus?: ApprovalStatus;
  createdByVendorId?: string;
}

/** Missing or unknown approvalStatus counts as APPROVED (existing products predate the field). */
export function approvalOf(v: unknown): ApprovalStatus {
  return v === "PENDING" || v === "REJECTED" ? v : "APPROVED";
}

/** A product that vendors may find and attach: on sale and approved. */
export const isAttachable = (d: Record<string, unknown>): boolean => isLiveStatus(d.status) && approvalOf(d.approvalStatus) === "APPROVED";
