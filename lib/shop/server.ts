// Server-only helpers for the shop's own API (/api/shop/*). The shop and the GlowVai admin panel share the Firebase
// project glowvai-38bde. Customers never write to the database from the browser: they call these routes, which check
// who they are (Firebase ID token), validate the input and write with the Admin SDK in the exact shape the admin reads.
import "server-only";
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getMessaging, type Messaging } from "firebase-admin/messaging";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { NextResponse, type NextRequest } from "next/server";
import { isPhoneAccountClaims, phoneSignInRequired } from "./account/rules";
import { markRevocationChecked, needsRevocationCheck } from "./revocationCache";
import { checkRateLimit, memoryCheck, type RateLimitInput, type RateLimitResult } from "./rateLimit";

let app: App | undefined;

export function adminApp(): App {
  if (app) return app;
  const existing = getApps().find((a) => a.name === "shop");
  if (existing) return (app = existing);
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is not set on the server.");
  const credentials = JSON.parse(raw.replace(/^﻿/, "").trim());
  app = initializeApp({ credential: cert(credentials), projectId: credentials.project_id }, "shop");
  return app;
}

export function db(): Firestore {
  return getFirestore(adminApp());
}

// Firebase Auth (Admin SDK) on the same app, for the vendor API's token checks.
export function adminAuth(): Auth {
  return getAuth(adminApp());
}

// Firebase Cloud Messaging (web push) on the same app. Used by lib/shop/notify.ts only.
export function messaging(): Messaging {
  return getMessaging(adminApp());
}

// Every 429 carries Retry-After (seconds) so clients back off instead of hammering. Default one minute.
export const json = (body: unknown, status = 200, retryAfterSeconds = 60) =>
  NextResponse.json(body, { status, headers: status === 429 ? { "Cache-Control": "no-store", "Retry-After": String(retryAfterSeconds) } : { "Cache-Control": "no-store" } });

// A successful public read that does not depend on the caller (no token, cookie or user id in the response), cached by
// the CDN. Never use it on a route that returns per-user data.
export function jsonPublic(body: unknown, sMaxAge = 60, staleWhileRevalidate = 300) {
  const res = NextResponse.json(body, { status: 200 });
  res.headers.set("Cache-Control", `public, max-age=0, s-maxage=${sMaxAge}, stale-while-revalidate=${staleWhileRevalidate}`);
  return res;
}

// The signed-in customer, from the Firebase ID token in the Authorization header. Anonymous sign-in counts: it gives
// every device a stable id, so its profile, orders and requests stay together.
export async function customerFrom(req: NextRequest): Promise<{ uid: string; anonymous: boolean; phoneAccount: boolean; phone: string | null } | null> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;
  try {
    // Same revocation rule as the vendor and rider apps: a token is fully checked against Firebase every minute, so
    // "sign out other devices" ends a stolen session within a minute and not at token expiry (up to an hour).
    const auth = getAuth(adminApp());
    const full = needsRevocationCheck(token);
    let decoded;
    try {
      decoded = await auth.verifyIdToken(token, full);
      if (full) markRevocationChecked(token);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? "";
      if (code === "auth/id-token-revoked" || code === "auth/user-disabled") return null;
      decoded = await auth.verifyIdToken(token);
    }
    return { uid: decoded.uid, anonymous: decoded.firebase?.sign_in_provider === "anonymous", phoneAccount: isPhoneAccountClaims(decoded), phone: decoded.phone_number ?? null };
  } catch {
    return null;
  }
}

// Server-side half of the account gate: with phone sign-in required (the same switch as the screens), a request from an
// anonymous browsing session is refused with 403, so a guest cannot call the account routes directly. Returns null to go on.
export function requirePhoneAccount(customer: { phoneAccount: boolean }): NextResponse | null {
  if (!phoneSignInRequired() || customer.phoneAccount) return null;
  return json({ ok: false, code: "PHONE_REQUIRED", error: "Sign in with your mobile number to continue." }, 403);
}

// Small per-instance limiter so one device cannot flood orders or tickets. Synchronous, so existing callers keep working.
// The counters are shared with the async limiter in ./rateLimit (in-memory path) and keyed by SHA-256 hash.
export function tooMany(key: string, max: number, windowMs: number): boolean {
  return !memoryCheck(key, max, windowMs).allowed;
}

// Input helpers live in ./text (no server imports) so the vendor API's pure modules and tests can use them too.
export { indianMobile, text } from "./text";

// The visitor's address as the platform reports it. Used to limit anonymous requests.
export function clientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for") ?? "";
  return forwarded.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

// Refuses a route when one visitor sends too many requests. Checked before anything else, so spam costs nothing.
export function limitByIp(req: NextRequest, route: string, max: number, windowMs = 60_000): NextResponse | null {
  return tooMany(`ip:${route}:${clientIp(req)}`, max, windowMs)
    ? json({ ok: false, error: "Too many requests. Please wait a minute and try again." }, 429, Math.ceil(windowMs / 1000))
    : null;
}

// Refuses a route when one signed-in customer sends too many requests.
export function limitByUser(uid: string, route: string, max: number, windowMs = 60_000): NextResponse | null {
  return tooMany(`user:${route}:${uid}`, max, windowMs)
    ? json({ ok: false, error: "Too many requests. Please wait a minute and try again." }, 429, Math.ceil(windowMs / 1000))
    : null;
}

// ---- Shared limiter (Firestore counter, see ./rateLimit). Same keys and responses as the sync helpers above.

// The Firestore handle for the shared limiter. Null when Firebase is not configured: the in-memory limiter then decides.
function sharedStore(): Firestore | null {
  try {
    return db();
  } catch {
    return null;
  }
}

// Shared check for any key. Only the sensitive routes call this; everything else uses the sync helpers.
export function checkShared(input: RateLimitInput): Promise<RateLimitResult> {
  return checkRateLimit(input, sharedStore());
}

function limited(result: RateLimitResult, message: string): NextResponse | null {
  if (result.allowed) return null;
  const res = json({ ok: false, error: message }, 429);
  res.headers.set("Retry-After", String(result.retryAfterSeconds));
  return res;
}

// Async check for any key, used by routes that need a custom limit. True when the request is over the limit.
export async function overLimit(key: string, max: number, windowMs: number, shared: boolean): Promise<boolean> {
  if (!shared) return tooMany(key, max, windowMs);
  return !(await checkShared({ key, max, windowMs })).allowed;
}

export async function limitByIpShared(req: NextRequest, route: string, max: number, windowMs = 60_000, message?: string): Promise<NextResponse | null> {
  const result = await checkShared({ key: `ip:${route}:${clientIp(req)}`, max, windowMs });
  return limited(result, message ?? "Too many requests. Please try again later.");
}

export async function limitByUserShared(uid: string, route: string, max: number, windowMs = 60_000, message?: string): Promise<NextResponse | null> {
  const result = await checkShared({ key: `user:${route}:${uid}`, max, windowMs });
  return limited(result, message ?? "Too many requests. Please try again later.");
}
