// Shapes the vendor operations screens read from the vendor API (docs/VENDOR_API.md, lib/vendor/*). Kept local so the
// pure modules in this folder have no imports from the foundation files.

export type SubstitutionPreference = "ALLOW_SUBSTITUTE" | "NO_SUBSTITUTE" | "CALL_ME";

export interface OpsOrderItem {
  productId: string;
  variantId: string | null;
  variantLabel: string | null;
  title: string;
  brand: string;
  quantity: number;
  unitPrice: number;
  imageUrl: string;
}

export interface OpsTimelineStep {
  /** Fixed label from the server, for example "Packed" or "Ready for pickup". */
  label: string;
  at: number | null;
}

export interface OpsReturn {
  returnId: string;
  orderId: string;
  type: string;
  reason: string;
  status: string;
  items: { productId: string; title: string; quantity: number }[];
  createdAt: number;
  updatedAt: number;
}

export type OpsDispatchState = "NOT_STARTED" | "FINDING_RIDER" | "RIDER_ASSIGNED" | "RIDER_AT_STORE" | "PICKED_UP" | "EXHAUSTED";

export interface OpsStageTimes {
  placedAt: number | null;
  acceptedAt: number | null;
  packedAt: number | null;
  readyAt: number | null;
  riderAssignedAt: number | null;
  pickedUpAt: number | null;
  deliveredAt: number | null;
  cancelledAt: number | null;
}

export interface OpsOrder {
  orderId: string;
  reference: string;
  status: string;
  vendorStatus: string;
  isOffer: boolean;
  items: OpsOrderItem[];
  itemCount: number;
  itemsValue: number;
  placedAt: number;
  updatedAt: number;
  acceptedAt?: number;
  packedAt?: number;
  readyAt?: number;
  customerFirstName?: string;
  cancelled: boolean;
  cancellationReason?: string;
  substitutionPreference: SubstitutionPreference | null;
  timeline: OpsTimelineStep[];
  offerExpiresAt?: number;
  pickup?: { issued: boolean; verifiedAt: number | null };
  // Order-flow fields (docs/VENDOR-ORDER-FLOW-2026-12.md). Optional so a response from an older server still renders.
  paymentMethod?: "COD" | "ONLINE";
  customer?: { firstName: string | null; area: string; pincode: string };
  distanceKm?: number | null;
  stageTimes?: OpsStageTimes;
  rider?: { firstName: string; vehicle: string | null } | null;
  dispatch?: { state: OpsDispatchState };
  sla?: { packBy: number | null; packMinutes: number };
  earnings?: { orderValue: number; commissionPct: number | null; net: number | null };
}

/** GET /api/vendor/orders response (ok flag stripped by the client). */
export interface OrdersPage {
  serverTime: number;
  offers: OpsOrder[];
  orders: OpsOrder[];
  removed?: string[];
  full?: boolean;
}

export interface InventoryLine {
  productId: string;
  variantId: string | null;
  stock: number;
  isAvailable: boolean;
  unitPriceOverride?: number;
  batchNo?: string;
  expiryDate?: string;
  updatedAt: number;
  lastRestockedAt: number;
}

export interface VariantView {
  id: string;
  label: string;
  price: number;
  mrp: number;
  stock: number | null;
  isAvailable: boolean;
  sku?: string;
}

export type ProductRequestStatus = "PENDING" | "APPROVED" | "REJECTED" | "NEEDS_INFO";

export interface ProductRequestView {
  id: string;
  name: string;
  brand: string;
  category: string;
  mrp: number;
  barcode: string | null;
  pictureUrls: string[];
  reason: string;
  status: ProductRequestStatus;
  staffNote: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface AnalyticsDayRow {
  date: string;
  orders: number;
  accepted: number;
  declined: number;
}

export interface AnalyticsResult {
  days: 7 | 30;
  ordersPerDay: AnalyticsDayRow[];
  totals: { orders: number; accepted: number; declined: number };
  averageAcceptSeconds: number | null;
  fulfilmentRate: number | null;
  fulfilled: number;
  settled: number;
  itemsSold: { productId: string; title: string; quantity: number }[];
  orderValue: { amount: number; orderCount: number };
  bounds: { perQueryLimit: number; truncated: boolean };
}
