// The web shop is closed to visitors (owner decision, 25 Dec 2026): shopping is in the app. Links to /shop that are already out
// there keep working where they can. Edge-safe and pure apart from Web Crypto, so middleware.ts and the tests share it.
import { legacyShopProductPath } from "./productShare";

const ORDER_ID = /^[A-Za-z0-9-]{6,40}$/;
const SHARE_TOKEN = /^[A-Za-z0-9_-]{43}$/;
const CODE = /^[A-Za-z0-9-]{3,32}$/;

// Where a /shop link goes when the visitor is not staff with a valid preview link.
export function closedShopTarget(params: URLSearchParams): string {
  const orderId = params.get("track") ?? "";
  const token = params.get("k") ?? "";
  if (ORDER_ID.test(orderId) && SHARE_TOKEN.test(token)) return `/track?track=${orderId}&k=${token}`;
  const product = legacyShopProductPath(params);
  if (product) return product;
  const ref = (params.get("ref") ?? "").trim();
  return CODE.test(ref) ? `/get-app?ref=${ref}` : "/get-app";
}

const fromBase64Url = (text: string): Uint8Array<ArrayBuffer> => {
  const bin = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

// The same check as verifyHomePreviewToken (previewToken.ts), with Web Crypto because middleware may run without node:crypto.
export async function isStaffPreview(token: string | null, now: number, secret: string | undefined): Promise<boolean> {
  if (!token || !secret || secret.length < 32) return false;
  const parts = token.split(".");
  if (parts.length !== 2 || !parts.every((p) => /^[A-Za-z0-9_-]+$/.test(p))) return false;
  try {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    if (!(await crypto.subtle.verify("HMAC", key, fromBase64Url(parts[1]), new TextEncoder().encode(parts[0])))) return false;
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[0]))) as { exp?: unknown; scope?: unknown };
    return typeof payload.exp === "number" && payload.exp > now && payload.scope === "home-preview";
  } catch {
    return false;
  }
}
