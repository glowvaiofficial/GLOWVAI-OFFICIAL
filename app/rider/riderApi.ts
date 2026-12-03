import { riderAuth } from "@/lib/rider-web/firebase";
// Browser helper for /api/rider/*. The session is an HttpOnly cookie; nothing secret is in the bundle.
export class ApiError extends Error {
  status: number;
  code: string;
  retryAfter: number;
  constructor(message: string, status: number, code: string, retryAfter = 0) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export async function api<T>(path: string, body?: Record<string, unknown>): Promise<T> {
  let res: Response;
  const headers: Record<string, string> = body ? { "Content-Type": "application/json" } : {};
  try {
    // A signed-in rider account sends its Firebase ID token; a partner with a PIN uses the session cookie.
    const user = riderAuth().currentUser;
    if (user) headers.Authorization = `Bearer ${await user.getIdToken()}`;
  } catch {
    // No token: the cookie path answers.
  }
  try {
    res = await fetch(path, {
      method: body ? "POST" : "GET",
      headers,
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      credentials: "same-origin",
    });
  } catch {
    throw new ApiError("No network. Check your connection and try again.", 0, "NETWORK");
  }
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; code?: string };
  if (!res.ok || !data.ok) throw new ApiError(data.error || "Something went wrong. Please try again.", res.status, data.code || "", Number(res.headers.get("Retry-After")) || 0);
  return data as T;
}

export type Payment = { method: "COD" | "ONLINE"; amountToCollect: number | null; paid: boolean };
export type Maps = { google: string; osm: string; geo: string };
export type Job = {
  orderId: string;
  status: string;
  itemsCount: number;
  payment: Payment;
  accepted: boolean;
  pickedUp: boolean;
  arrived: boolean;
  cashCollected: boolean;
  exceptionOpen: boolean;
  exceptionKind: string;
  pickup: { storeName: string; address: string; phone: string | null; maps: Maps };
  drop: { area: string; pincode: string; phoneMasked: string; firstName?: string; address?: string; landmark?: string; phone?: string | null; maps?: Maps };
  distanceKm: number | null;
  etaMin: number | null;
  earning: number;
};
export type Profile = { firstName: string; name: string; vehicle: string; phoneMasked: string; online: boolean };
export type Earnings = {
  today: { jobs: number; amount: number };
  week: { jobs: number; amount: number };
  unsettled: number;
  settled: number;
  cash: { collected: number; deposited: number; balance: number; orders: number; pendingOrders: number };
  days: { day: string; jobs: number; amount: number }[];
  recent: { orderId: string; amount: number; at: number; settled: boolean }[];
};
export type HistoryRow = { orderId: string; deliveredAt: number; itemsCount: number; area: string; cash: number };

export const money = (n: number) => `₹${(Math.round(n * 100) / 100).toLocaleString("en-IN")}`;
