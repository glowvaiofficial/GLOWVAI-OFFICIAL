// The one wrapper every /api/vendor route uses, so each route runs the same checks in the same order:
// origin (CORS) -> IP rate limit -> Firebase token -> per-user rate limit -> the route's own validation and work.
// Responses are JSON with Cache-Control: no-store. Unexpected errors are logged and answered with a friendly message.
import { logRequest } from "@/lib/shop/requestLog";
import { timed } from "@/lib/shop/timing";
import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { clientIp, overLimit } from "@/lib/shop/server";
import { vendorIdentity, type VendorIdentity } from "./auth";
import { allowedOrigins, checkOrigin, corsHeaders, type OriginCheck } from "./cors";
import { vendorClientOf } from "./clientSource";
import { VendorError, errorBody, invalid } from "./errors";

export interface Limit {
  max: number;
  windowMs: number;
}
export const perMinute = (max: number): Limit => ({ max, windowMs: 60_000 });
export const perHour = (max: number): Limit => ({ max, windowMs: 3_600_000 });

const MAX_BODY_BYTES = 32 * 1024;

function originOf(req: NextRequest): OriginCheck {
  return checkOrigin(req.headers.get("origin"), allowedOrigins(process.env));
}

function respond(body: Record<string, unknown>, status: number, origin: OriginCheck, retryAfter = 60): NextResponse {
  // Every 429 carries Retry-After (seconds).
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...(status === 429 ? { "Retry-After": String(retryAfter) } : {}), ...corsHeaders(origin) } });
}

/** CORS preflight. Allowed origins get the CORS headers; others get 403 without them, so the browser blocks the call. */
export function preflight(req: NextRequest): NextResponse {
  const origin = originOf(req);
  const status = origin.kind === "denied" ? 403 : 204;
  return new NextResponse(null, { status, headers: { "Cache-Control": "no-store", ...corsHeaders(origin) } });
}

/** Reads a small JSON body. Missing or broken JSON is an INVALID_INPUT refusal. */
export async function readJson(req: NextRequest, maxBytes: number = MAX_BODY_BYTES): Promise<unknown> {
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > maxBytes) throw new VendorError("PAYLOAD_TOO_LARGE", 413);
  const raw = await req.text().catch(() => "");
  if (raw.length > maxBytes) throw new VendorError("PAYLOAD_TOO_LARGE", 413);
  if (!raw) throw invalid("Send the request details as JSON.");
  try {
    return JSON.parse(raw);
  } catch {
    throw invalid("Send the request details as JSON.");
  }
}

export interface VendorContext<P> {
  req: NextRequest;
  me: VendorIdentity;
  params: P;
}

interface RouteOptions {
  /** Rate-limit key for this route and method. */
  route: string;
  ip: Limit;
  user: Limit;
  /** Only GET /me answers accounts whose email is not verified yet. */
  allowUnverified?: boolean;
  /** Count the ip and user limits in the shared limiter (Firestore counter). Off unless a route asks for it. */
  shared?: boolean;
}

export function vendorRoute<P extends Record<string, string> = Record<string, never>>(
  opts: RouteOptions,
  work: (ctx: VendorContext<P>) => Promise<Record<string, unknown> | NextResponse>,
) {
  return async (req: NextRequest, context: { params: Promise<P> }): Promise<NextResponse> => {
    const origin = originOf(req);
    let retryAfter = 60;
    const started = Date.now();
    const log = (status: number, error?: string) => logRequest({ api: "vendor", route: opts.route, status, ms: Date.now() - started, requestId: req.headers.get("x-vercel-id") ?? "", error });
    try {
      if (origin.kind === "denied") throw new VendorError("ORIGIN_NOT_ALLOWED", 403);
      // The ip limit and the sign-in check do not depend on each other: run them side by side (a refused ip still wins).
      const ipCheck = overLimit(`ip:vendor-${opts.route}:${clientIp(req)}`, opts.ip.max, opts.ip.windowMs, opts.shared === true);
      const identity = vendorIdentity(req.headers.get("authorization"), { allowUnverified: opts.allowUnverified }).then((v) => ({ v }), (e: unknown) => ({ e }));
      if (await ipCheck) { retryAfter = Math.ceil(opts.ip.windowMs / 1000); throw new VendorError("RATE_LIMITED", 429); }
      const who = await identity;
      if ("e" in who) throw who.e;
      const me = who.v;
      if (await overLimit(`user:vendor-${opts.route}:${me.uid}`, opts.user.max, opts.user.windowMs, opts.shared === true)) { retryAfter = Math.ceil(opts.user.windowMs / 1000); throw new VendorError("RATE_LIMITED", 429); }
      // Label only (X-Glowvai-Client): lets server logs tell the vendor app from the vendor site.
      if (process.env.VENDOR_LOG_CLIENT === "1") console.info(`[vendor-api] ${opts.route} client=${vendorClientOf(req.headers)}`);
      const params = ((await context?.params) ?? {}) as P;
      const body = await timed(`vendor ${opts.route}`, () => work({ req, me, params }));
      log(200);
      if (body instanceof NextResponse) return body; // a file, not JSON
      return respond({ ...body, ok: true }, 200, origin);
    } catch (err) {
      if (err instanceof VendorError) return respond(errorBody(err), err.status, origin, retryAfter);
      console.error(`[vendor-api] ${opts.route} failed`, err);
      log(500, (err as Error | undefined)?.name ?? "error");
      return respond(errorBody(new VendorError("INTERNAL", 500)), 500, origin);
    }
  };
}
