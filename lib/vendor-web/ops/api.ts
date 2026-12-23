// Typed calls to the vendor operations routes. Every call goes through vendorFetch (foundation), which adds the token,
// retries once on 401 and throws VendorApiError. Nothing here polls; the provider decides when to call fetchOrders.
import { vendorFetch } from "../api";
import { messageForError } from "../errors";
import { showToast } from "../toast";
import type { DeclineReason } from "./decline";
import type { ProductRequestPayload } from "./productRequest";
import type { AnalyticsResult, InventoryLine, OpsOrder, OpsReturn, OrdersPage, ProductRequestView, VariantView } from "./types";
import type { LedgerResult } from "./ledgerTypes";
import type { SaveItem } from "./inventory";

/** Runs a write and tells the vendor how it went: a short toast for success and for failure. The error is re-thrown for the screen. */
async function act<T>(run: Promise<T>, ok: string | null): Promise<T> {
  try {
    const result = await run;
    if (ok) showToast(ok);
    return result;
  } catch (err) {
    showToast(messageForError(err), "error");
    throw err;
  }
}

export interface StatusResponse {
  isOnline: boolean;
  lastSeenAt: number;
}

export function setOnline(isOnline: boolean, reason?: string): Promise<StatusResponse> {
  return vendorFetch<StatusResponse>("/status", { method: "POST", body: reason ? { isOnline, reason } : { isOnline }, idempotent: true });
}

/** Says "this store is here". It never changes the switch; the answer carries the switch as saved on the server. */
export function sendHeartbeat(): Promise<StatusResponse> {
  return vendorFetch<StatusResponse>("/status", { method: "POST", body: { isOnline: true, heartbeat: true }, idempotent: true });
}

/** since undefined = full list. Otherwise only what changed after `since`. */
export function fetchOrders(since?: number): Promise<OrdersPage & { ok?: true }> {
  const path = since === undefined ? "/orders" : `/orders?since=${Math.max(0, Math.floor(since))}`;
  return vendorFetch<OrdersPage & { ok?: true }>(path);
}

export function acceptOrder(orderId: string): Promise<{ order: OpsOrder }> {
  return act(vendorFetch<{ order: OpsOrder }>(`/orders/${encodeURIComponent(orderId)}/accept`, { method: "POST" }), "Order accepted. Pack it now.");
}

export function declineOrder(orderId: string, body: { reason: DeclineReason; note?: string }): Promise<{ orderId: string }> {
  return act(vendorFetch<{ orderId: string }>(`/orders/${encodeURIComponent(orderId)}/decline`, { method: "POST", body }), "Order declined.");
}

export function markPacked(orderId: string, checkedProductIds: string[]): Promise<{ order: OpsOrder }> {
  return act(
    vendorFetch<{ order: OpsOrder }>(`/orders/${encodeURIComponent(orderId)}/packed`, { method: "POST", body: { checkedProductIds } }),
    "Order marked packed.",
  );
}

export function markReady(orderId: string): Promise<{ order: OpsOrder }> {
  return act(vendorFetch<{ order: OpsOrder }>(`/orders/${encodeURIComponent(orderId)}/ready`, { method: "POST" }), "Order marked ready for pickup.");
}

export function fetchReturns(): Promise<{ returns: OpsReturn[] }> {
  return vendorFetch<{ returns: OpsReturn[] }>("/returns");
}

export interface InventoryResponse {
  items: InventoryLine[];
  variants?: Record<string, VariantView[]>;
}

export function fetchInventory(): Promise<InventoryResponse> {
  return vendorFetch<InventoryResponse>("/inventory?variants=1");
}

export function saveInventory(items: SaveItem[]): Promise<{ items: InventoryLine[] }> {
  return act(vendorFetch<{ items: InventoryLine[] }>("/inventory", { method: "PUT", body: { items } }), "Inventory saved.");
}

export function fetchProductRequests(): Promise<{ requests: ProductRequestView[] }> {
  return vendorFetch<{ requests: ProductRequestView[] }>("/product-requests");
}

export function createProductRequest(body: ProductRequestPayload): Promise<{ request: ProductRequestView }> {
  return act(vendorFetch<{ request: ProductRequestView }>("/product-requests", { method: "POST", body }), "Request sent to GlowVai.");
}

export function fetchAnalytics(days: 7 | 30): Promise<AnalyticsResult> {
  return vendorFetch<AnalyticsResult>(`/analytics?days=${days}`);
}

export function registerPushToken(token: string): Promise<{ registered: boolean; devices: number }> {
  return vendorFetch<{ registered: boolean; devices: number }>("/push-token", {
    method: "POST",
    body: { token, platform: "web", tokenType: "FCM" },
  });
}

export function fetchPayouts(): Promise<LedgerResult> {
  return vendorFetch<LedgerResult>("/payouts");
}

export function cancelOrder(orderId: string, body: { reason: DeclineReason; note?: string }): Promise<{ orderId: string }> {
  return act(vendorFetch<{ orderId: string }>(`/orders/${encodeURIComponent(orderId)}/cancel`, { method: "POST", body }), "Order cancelled.");
}

export interface PickupState {
  orderId: string;
  status: string;
  code: string | null;
  verifiedAt: number | null;
}

export function fetchPickup(orderId: string): Promise<PickupState> {
  return vendorFetch<PickupState>(`/orders/${encodeURIComponent(orderId)}/pickup`);
}

export function confirmPickup(orderId: string, code: string): Promise<{ orderId: string; verified: boolean }> {
  return act(vendorFetch<{ orderId: string; verified: boolean }>(`/orders/${encodeURIComponent(orderId)}/pickup`, { method: "POST", body: { code } }), "Handover confirmed.");
}

export interface VendorDocument {
  key: "pan" | "gst" | "licence" | "bank";
  name: string;
  mime: string;
  size: number;
  uploadedAt: number;
}

export function fetchDocuments(): Promise<{ documents: VendorDocument[]; requested: string[] }> {
  return vendorFetch<{ documents: VendorDocument[]; requested: string[] }>("/documents");
}

export function uploadDocument(key: string, dataUrl: string): Promise<{ documents: VendorDocument[]; resubmitted: boolean }> {
  return act(vendorFetch<{ documents: VendorDocument[]; resubmitted: boolean }>("/documents", { method: "POST", body: { key, dataUrl } }), "Document uploaded.");
}
