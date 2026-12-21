// Vendor product-picture uploads. Pure parts: base64 + magic-byte checks, chunking, ids and the public URL. The Firestore
// writes live in the route. Firebase Storage is not available on the Spark plan, so (like KYC documents and homepage pictures)
// the bytes are kept in Firestore: catalogImages/{id} (metadata) with the bytes split over catalogImages/{id}/parts/{n},
// because one Firestore document holds at most 1 MiB. They are served by GET /api/shop/catalog-image/{id}.
import { randomBytes } from "node:crypto";
import type { Result } from "../vendor/validation";

export const MAX_IMAGE_BYTES = 1_500_000; // decoded
/** Body cap for readJson: base64 of MAX_IMAGE_BYTES (4/3) plus JSON and prefix room. */
export const MAX_IMAGE_BODY_BYTES = Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 2048;
export const CHUNK_BYTES = 700_000;
export const DAILY_UPLOAD_CAP = 20;
export const IMAGE_PATH = "/api/shop/catalog-image/";
export const IMAGE_ID_RE = /^[0-9a-f]{24}$/;

export type ImageMime = "image/jpeg" | "image/png" | "image/webp";

/** The real type from the first bytes, or null. The declared type is never trusted. */
export function sniffImage(b: Buffer): ImageMime | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.length >= 12 && b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

export interface ImageUpload { mime: ImageMime; bytes: Buffer }

const fail = (error: string, field = "image"): { ok: false; error: string; field: string } => ({ ok: false, error, field });

/** Body: { image: "<base64>" } (a data: URL prefix is tolerated). `mime` may be sent but must agree with the bytes. */
export function parseImageUpload(body: unknown): Result<ImageUpload> {
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("Send the picture.", "body");
  const b = body as Record<string, unknown>;
  let raw = typeof b.image === "string" ? b.image.trim() : typeof b.imageBase64 === "string" ? b.imageBase64.trim() : "";
  const m = /^data:([a-z]+\/[a-z.+-]+);base64,/.exec(raw);
  if (m) raw = raw.slice(m[0].length);
  if (!raw) return fail("Send the picture as base64.");
  if (raw.length > Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 4) return fail("The picture is too large. Keep it under 1.5 MB.");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(raw) || raw.length % 4 === 1) return fail("The picture is not valid base64.");
  const bytes = Buffer.from(raw, "base64");
  if (bytes.length === 0) return fail("That file is empty.");
  if (bytes.length > MAX_IMAGE_BYTES) return fail("The picture is too large. Keep it under 1.5 MB.");
  const mime = sniffImage(bytes);
  if (!mime) return fail("Only JPEG, PNG or WebP pictures are accepted.");
  const declared = typeof b.mime === "string" ? b.mime : m ? m[1] : "";
  if (declared && declared !== mime) return fail("The picture type does not match its contents.");
  return { ok: true, value: { mime, bytes } };
}

export const newImageId = (): string => randomBytes(12).toString("hex");

export function chunkBytes(bytes: Buffer, size = CHUNK_BYTES): Buffer[] {
  const out: Buffer[] = [];
  for (let i = 0; i < bytes.length; i += size) out.push(bytes.subarray(i, i + size));
  return out;
}

const siteBase = (): string => (process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://glowvai.in").replace(/\/+$/, "");
export const imageUrlOf = (id: string): string => `${siteBase()}${IMAGE_PATH}${id}`;

/** Hosts that serve our own uploads. */
export function ownImageHosts(): string[] {
  const hosts = new Set(["glowvai.in", "www.glowvai.in"]);
  try { hosts.add(new URL(siteBase()).hostname.toLowerCase()); } catch { /* keep defaults */ }
  return [...hosts];
}

/** True only for https://<our host>/api/shop/catalog-image/<24 hex>, nothing else (no query, no extra path, default port). */
export function isOwnImageUrl(raw: string): boolean {
  let url: URL;
  try { url = new URL(raw); } catch { return false; }
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash) return false;
  if (!ownImageHosts().includes(url.hostname.toLowerCase())) return false;
  return url.pathname.startsWith(IMAGE_PATH) && IMAGE_ID_RE.test(url.pathname.slice(IMAGE_PATH.length));
}
