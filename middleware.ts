import { NextRequest, NextResponse } from "next/server";
import { closedShopTarget, isStaffPreview } from "./lib/shop/webShopClosed";

// Guards the admin console. A request to /admin2006/console is only forwarded when the browser holds a valid admin
// session cookie, signed with SESSION_SECRET. Edge-safe: it uses Web Crypto, not node:crypto.
const COOKIE = "gv_admin";

const encoder = new TextEncoder();

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function isValidSession(token: string | undefined, secret: string): Promise<boolean> {
  if (!token) return false;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return false;
  const expected = await hmacHex(secret, `admin:${payload}`);
  if (sig.length !== expected.length) return false;
  // Constant-time comparison of two equal-length hex strings.
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0 && Date.now() < Number(payload);
}

export async function middleware(req: NextRequest) {
  // The web shop is closed: shopping is in the app. Only a signed, unexpired preview link from the admin panel opens it.
  const path = req.nextUrl.pathname;
  if (path === "/shop" || path.startsWith("/shop/")) {
    if (path === "/shop" && (await isStaffPreview(req.nextUrl.searchParams.get("preview"), Date.now(), process.env.PREVIEW_SECRET))) return NextResponse.next();
    return NextResponse.redirect(new URL(closedShopTarget(req.nextUrl.searchParams), req.url), 307);
  }
  const secret = process.env.SESSION_SECRET;
  const ok = Boolean(secret) && (await isValidSession(req.cookies.get(COOKIE)?.value, secret as string));
  if (!ok) return NextResponse.redirect(new URL("/admin2006", req.url));
  return NextResponse.next();
}

export const config = {
  matcher: ["/shop/:path*", "/admin2006/console/:path*"],
};
