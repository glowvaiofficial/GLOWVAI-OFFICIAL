// Closing a cash-on-delivery order no store accepted, without anyone having an app open. The function that placed the order
// rings the stores and cannot stay alive until the offer closes (300 s limit, the offer closes after 6 minutes), so it asks a
// second function (app/api/shop/internal/close-unaccepted) to wait out the rest and close the order.
// No server-only imports, so the tests can load it. The close itself is expireUnacceptedOrder in ./expireOrders.ts.
import { offerCloseOf, offerStartOf } from "../vendor/offerWindow";
import { isExpiredUnaccepted } from "./expireRules";
import { internalSecret, SIGNATURE_HEADER, signInternalRequest, TIMESTAMP_HEADER } from "./refunds";

type Doc = Record<string, unknown>;

export const CLOSE_UNACCEPTED_PATH = "/api/shop/internal/close-unaccepted";
/** The longest the second function sleeps. The rest of its 300 s is for reading and closing the order. */
export const CLOSE_MAX_WAIT_MS = 285_000;
/** The second function is asked only once the close is this near, so it can reach it. */
export const CLOSE_ASK_WITHIN_MS = 280_000;

/** When the order may be closed: one second after its offer ends. */
export const closeAtOf = (order: Doc): number => offerStartOf(order) + offerCloseOf(order) + 1_000;

/** The system would close this order if no store takes it (a waiting cash order). A staff re-offer may run out before then. */
export const closesUnaccepted = (order: Doc | undefined): order is Doc => !!order && isExpiredUnaccepted({ ...order, dispatch: undefined }, closeAtOf(order));

/** How long the second function sleeps before closing the order. */
export const closeWaitMs = (order: Doc, now: number): number => Math.min(CLOSE_MAX_WAIT_MS, Math.max(0, closeAtOf(order) - now));

export function parseCloseRequest(body: unknown): string | null {
  const orderId = body && typeof body === "object" ? (body as Doc).orderId : undefined;
  return typeof orderId === "string" && /^[A-Za-z0-9_-]{1,140}$/.test(orderId) ? orderId : null;
}

/**
 * Asks the second function to close the order. True when there is nothing more to do: it was asked, or the shop is not set up
 * for it. False means ask again later: the close is still too far away, or the request failed.
 */
export async function askToClose(orderId: string, order: Doc, now: number, env: Record<string, string | undefined> = process.env, send: typeof fetch = fetch): Promise<boolean> {
  if (!closesUnaccepted(order)) return true;
  const secret = internalSecret(env);
  const base = (env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/+$/, "");
  if (!secret || !base) return true;
  if (closeAtOf(order) - now > CLOSE_ASK_WITHIN_MS) return false;
  try {
    const body = JSON.stringify({ orderId });
    const timestamp = String(now);
    const res = await send(`${base}${CLOSE_UNACCEPTED_PATH}`, {
      method: "POST",
      headers: { "content-type": "application/json", [TIMESTAMP_HEADER]: timestamp, [SIGNATURE_HEADER]: signInternalRequest(secret, timestamp, body) },
      body,
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error("[close-unaccepted] request refused", res.status);
    return res.ok;
  } catch {
    console.error("[close-unaccepted] request failed");
    return false;
  }
}
