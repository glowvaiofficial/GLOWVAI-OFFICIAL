// The one API client of the vendor website: every call to /api/vendor/* goes through vendorFetch. Same origin, Bearer
// Firebase ID token, JSON in and out. Every failure becomes a VendorApiError with a friendly message.
//
// Network rules (own wifi, patchy mobile data):
// - 12 s timeout per attempt.
// - A GET (and a write the caller marks `idempotent`, such as the heartbeat) is tried up to 3 times in all, with
//   exponential backoff and jitter, on a network failure, a timeout or a 502/503/504. A 429 waits for Retry-After once.
// - A write is never sent twice by the client (only the expired-token replay below, which the server never processed).
// - Successful list GETs are remembered in memory (peekCached) so a screen can show the last answer while it refreshes.
// - The connection state ("Slow connection...", "Offline - reconnecting...") is reported to lib/vendor-web/connection.

import { VendorApiError, friendlyMessage, NETWORK_MESSAGE } from "./errors";
import { vendorAuth } from "./firebase";
import { SLOW_AFTER_MS, backoffDelay, blockedFor, isRetryableStatus, parseRetryAfter, reportLimited, reportOffline, reportOk, reportSlow } from "./connection";

export type VendorMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

const API_BASE = "/api/vendor";
const TIMEOUT_MS = 12_000;
const GET_ATTEMPTS = 3;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * `path` is relative to /api/vendor, with a leading slash: vendorFetch("/me") calls /api/vendor/me.
 * A path that already starts with /api/vendor is used as it is.
 */
function urlFor(path: string): string {
  if (path.startsWith("/api/vendor")) return path;
  return `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
}

// Last good answer per URL, for lists. Cleared on sign-out.
const LIST_PATHS = /^\/api\/vendor\/(orders|inventory|payouts|analytics|product-requests|support|returns|documents|notifications)(\?|$)/;
const cache = new Map<string, unknown>();

/** The last good answer for a list path (as given to vendorFetch), or undefined. */
export function peekCached<T>(path: string): T | undefined {
  return cache.get(urlFor(path)) as T | undefined;
}

export function clearApiCache(): void {
  cache.clear();
}

async function sendOnce(url: string, method: VendorMethod, body: unknown, token: string): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let slow = false;
  const slowTimer = setTimeout(() => {
    slow = true;
    reportSlow(true);
  }, SLOW_AFTER_MS);
  try {
    const headers: Record<string, string> = { Authorization: `Bearer ${token}`, Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    return await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: controller.signal,
    });
  } catch {
    // Offline, DNS, CORS or timeout: the same friendly line for all of them.
    throw new VendorApiError(0, "NETWORK", NETWORK_MESSAGE);
  } finally {
    clearTimeout(timer);
    clearTimeout(slowTimer);
    if (slow) reportSlow(false);
  }
}

async function readBody(res: Response): Promise<Record<string, unknown> | null> {
  try {
    const parsed: unknown = await res.json();
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function codeFor(status: number): string {
  if (status === 401) return "UNAUTHENTICATED";
  if (status === 403) return "NOT_A_VENDOR_ACCOUNT";
  if (status === 404) return "NOT_FOUND";
  if (status === 413) return "PAYLOAD_TOO_LARGE";
  if (status === 429) return "RATE_LIMITED";
  return "INTERNAL";
}

export async function vendorFetch<T>(path: string, init: { method?: VendorMethod; body?: unknown; idempotent?: boolean } = {}): Promise<T> {
  const method: VendorMethod = init.method ?? "GET";
  const url = urlFor(path);
  const auth = vendorAuth();
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) throw new VendorApiError(401, "UNAUTHENTICATED", friendlyMessage("UNAUTHENTICATED"));

  const retryable = method === "GET" || init.idempotent === true;
  const maxAttempts = retryable ? GET_ATTEMPTS : 1;
  // After a 429, new reads wait out Retry-After instead of hammering the server.
  if (method === "GET") {
    const wait = blockedFor();
    if (wait > 0) await sleep(wait);
  }

  let res: Response | null = null;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      res = await sendOnce(url, method, init.body, await user.getIdToken());
      if (res.status === 401) {
        // The token may have expired between the check and the call: get a fresh one and try once more.
        res = await sendOnce(url, method, init.body, await user.getIdToken(true));
      }
    } catch (err) {
      if (attempt + 1 < maxAttempts) {
        await sleep(backoffDelay(attempt));
        continue;
      }
      reportOffline();
      throw err;
    }
    if (res.status === 429) {
      const wait = parseRetryAfter(res.headers.get("Retry-After")) || backoffDelay(attempt + 1);
      reportLimited(wait);
      if (retryable && attempt + 1 < maxAttempts) {
        await sleep(wait);
        continue;
      }
      break;
    }
    if (isRetryableStatus(res.status) && attempt + 1 < maxAttempts) {
      await sleep(backoffDelay(attempt));
      continue;
    }
    break;
  }
  if (!res) throw new VendorApiError(0, "NETWORK", NETWORK_MESSAGE);
  if (res.status !== 429) reportOk();

  const body = await readBody(res);
  if (res.ok && body && body.ok === true) {
    if (method === "GET" && LIST_PATHS.test(url)) cache.set(url, body);
    return body as T;
  }

  const code = typeof body?.code === "string" && body.code ? body.code : codeFor(res.status);
  const serverText = typeof body?.error === "string" ? body.error : undefined;
  // INVALID_INPUT texts name the exact field and are already plain language, so the server's words are shown as they are.
  const message = code === "INVALID_INPUT" && serverText ? serverText.slice(0, 300) : friendlyMessage(code, serverText);
  const details: Record<string, unknown> = {};
  if (body) for (const [k, v] of Object.entries(body)) if (k !== "ok" && k !== "error" && k !== "code") details[k] = v;
  throw new VendorApiError(res.status, code, message, details);
}
