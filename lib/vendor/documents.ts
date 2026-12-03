// KYC document uploads. Firebase Storage is not available (Spark plan), so a small image or PDF is kept as a data URL in
// vendorApplications/VAPP-{uid}/documents/{key} (never inside the application document itself). The application document
// only holds `documentsSummary` (no file content). Pure functions: nothing here touches the database.
import type { Result } from "./validation";

export const DOC_KEYS = { pan: "PAN card", gst: "GST certificate", licence: "Shop licence", bank: "Bank proof" } as const;
export type DocKey = keyof typeof DOC_KEYS;
export const DOC_KEY_LIST = Object.keys(DOC_KEYS) as DocKey[];
export const MAX_DOC_BYTES = 300 * 1024;
/** base64 of MAX_DOC_BYTES plus the data URL prefix. */
export const MAX_DOC_BODY_BYTES = 420 * 1024;
export const DOC_MIMES = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;

export interface DocSummary {
  key: DocKey;
  name: string;
  mime: string;
  size: number;
  uploadedAt: number;
}

export interface DocUpload extends DocSummary {
  dataUrl: string;
}

const fail = (error: string): { ok: false; error: string; field: string } => ({ ok: false, error, field: "dataUrl" });

const SIGNATURES: Record<string, (b: Buffer) => boolean> = {
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) => b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])),
  "image/webp": (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
  "application/pdf": (b) => b.subarray(0, 4).toString("latin1") === "%PDF",
};

export function parseDocumentUpload(body: unknown, now: number): Result<DocUpload> {
  const b = (body && typeof body === "object" && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
  const key = typeof b.key === "string" ? b.key : "";
  if (!(DOC_KEY_LIST as string[]).includes(key)) return { ok: false, error: "Choose which document this is.", field: "key" };
  const url = typeof b.dataUrl === "string" ? b.dataUrl : "";
  const m = /^data:([a-z]+\/[a-z.+-]+);base64,([A-Za-z0-9+/]+={0,2})$/.exec(url);
  if (!m) return fail("Upload a photo (JPG, PNG, WebP) or a PDF.");
  const mime = m[1];
  if (!(DOC_MIMES as readonly string[]).includes(mime)) return fail("Only JPG, PNG, WebP or PDF files are accepted.");
  const bytes = Buffer.from(m[2], "base64");
  if (bytes.length === 0) return fail("That file is empty.");
  if (bytes.length > MAX_DOC_BYTES) return fail(`The file is too large. Keep it under ${Math.round(MAX_DOC_BYTES / 1024)} KB (a smaller photo or a compressed PDF).`);
  if (!SIGNATURES[mime](bytes)) return fail("That file does not look like a real " + mime.split("/")[1].toUpperCase() + ".");
  return { ok: true, value: { key: key as DocKey, name: DOC_KEYS[key as DocKey], mime, size: bytes.length, uploadedAt: now, dataUrl: url } };
}

export function summaryOf(app: Record<string, unknown> | null | undefined): DocSummary[] {
  const raw = Array.isArray(app?.documentsSummary) ? (app?.documentsSummary as unknown[]) : [];
  return raw
    .map((r) => (r ?? {}) as Record<string, unknown>)
    .filter((r) => typeof r.key === "string" && (DOC_KEY_LIST as string[]).includes(r.key))
    .map((r) => ({ key: r.key as DocKey, name: DOC_KEYS[r.key as DocKey], mime: String(r.mime ?? ""), size: Number(r.size) || 0, uploadedAt: Number(r.uploadedAt) || 0 }));
}

export function withDocument(list: DocSummary[], next: DocSummary): DocSummary[] {
  return [...list.filter((d) => d.key !== next.key), next].sort((a, b) => DOC_KEY_LIST.indexOf(a.key) - DOC_KEY_LIST.indexOf(b.key));
}

/** Document names the team asked for, as keys. */
export const keysForNames = (names: string[]): DocKey[] => DOC_KEY_LIST.filter((k) => names.includes(DOC_KEYS[k]));

/** Every requested document has an upload newer than the team's request. */
export function requestFulfilled(requested: string[], list: DocSummary[], decisionAt: number): boolean {
  const keys = keysForNames(requested);
  return keys.length > 0 && keys.every((k) => (list.find((d) => d.key === k)?.uploadedAt ?? 0) > decisionAt);
}
