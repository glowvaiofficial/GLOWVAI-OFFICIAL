// Keeping a waiting order on offer without anyone having an app open. The function that placed the order rings the stores and
// must end within 300 s, so it hands the order to a second function (app/api/shop/internal/keep-offering) for about five more
// minutes. After that the 15-minute schedule (app/api/cron/stuck-orders) and every open app go on (lib/shop/waitingOrders.ts).
// No server-only imports, so the tests can load it.
import { internalSecret, SIGNATURE_HEADER, signInternalRequest, TIMESTAMP_HEADER } from "./refunds";

type Doc = Record<string, unknown>;

export const KEEP_OFFERING_PATH = "/api/shop/internal/keep-offering";
/** How long one function keeps asking. The rest of its 300 s is for the last round. */
export const SESSION_MS = 270_000;
export const SESSION_STEP_MS = 30_000;

export function parseKeepRequest(body: unknown): string | null {
  const orderId = body && typeof body === "object" ? (body as Doc).orderId : undefined;
  return typeof orderId === "string" && /^[A-Za-z0-9_-]{1,140}$/.test(orderId) ? orderId : null;
}

/** Asks the second function to go on with this order. A failure only means the schedule takes over sooner. Never throws. */
export async function askToKeepOffering(orderId: string, now: number, env: Record<string, string | undefined> = process.env, send: typeof fetch = fetch): Promise<boolean> {
  const secret = internalSecret(env);
  const base = (env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/+$/, "");
  if (!secret || !base) return false;
  try {
    const body = JSON.stringify({ orderId });
    const timestamp = String(now);
    const res = await send(`${base}${KEEP_OFFERING_PATH}`, {
      method: "POST",
      headers: { "content-type": "application/json", [TIMESTAMP_HEADER]: timestamp, [SIGNATURE_HEADER]: signInternalRequest(secret, timestamp, body) },
      body,
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error("[keep-offering] request refused", res.status);
    return res.ok;
  } catch {
    console.error("[keep-offering] request failed");
    return false;
  }
}

/** Runs `round` every SESSION_STEP_MS until it says nothing is waiting (false) or the time is up. One failed round does not end it. */
export async function askInRounds(round: () => Promise<boolean>, opts: { ms?: number; wait?: (ms: number) => Promise<unknown>; clock?: () => number } = {}): Promise<number> {
  const clock = opts.clock ?? Date.now;
  const wait = opts.wait ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const end = clock() + (opts.ms ?? SESSION_MS);
  let rounds = 0;
  for (;;) {
    rounds += 1;
    try {
      if (!(await round())) return rounds;
    } catch (err) {
      console.error("[keep-offering] round failed", (err as { code?: string })?.code ?? "UNKNOWN");
    }
    if (clock() + SESSION_STEP_MS > end) return rounds;
    await wait(SESSION_STEP_MS);
  }
}
