// The one way the rider account pages call /api/rider/{account,application,documents}. Same origin, Bearer Firebase ID
// token, JSON in and out. A 401 gets one retry with a freshly issued token.
import { ApiError } from "@/app/rider/riderApi";
import { riderAuth } from "./firebase";

const NETWORK = "Can't reach GlowVai. Check your internet and try again.";

async function sendOnce(url: string, body: unknown, token: string): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const headers: Record<string, string> = { Authorization: `Bearer ${token}`, Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    return await fetch(url, { method: body === undefined ? "GET" : "POST", headers, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store", signal: controller.signal });
  } catch {
    throw new ApiError(NETWORK, 0, "NETWORK");
  } finally {
    clearTimeout(timer);
  }
}

/** `path` is relative to /api/rider, for example riderFetch("/account"). Pass `body` to POST. */
export async function riderFetch<T>(path: string, body?: unknown): Promise<T> {
  const auth = riderAuth();
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) throw new ApiError("Your session has ended. Please sign in again.", 401, "UNAUTHENTICATED");
  const url = `/api/rider${path}`;
  let res = await sendOnce(url, body, await user.getIdToken());
  if (res.status === 401) res = await sendOnce(url, body, await user.getIdToken(true));
  const data = (await res.json().catch(() => null)) as (Record<string, unknown> & { ok?: boolean; error?: string; code?: string }) | null;
  if (res.ok && data?.ok) return data as T;
  throw new ApiError(data?.error || "Something went wrong. Please try again.", res.status, data?.code || "", Number(res.headers.get("Retry-After")) || 0);
}
