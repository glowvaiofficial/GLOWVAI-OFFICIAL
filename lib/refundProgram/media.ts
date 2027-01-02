// Private files of the Refund Program: daily photos, scan photos and reaction photos. They live in one locked storage
// bucket (no public access, encrypted at rest by Google Cloud). A phone can only send one file to the one place the server
// names, for ten minutes; it can never list anything. A customer may open their own milestone photos through a link that works for ten minutes.
import "server-only";
import { randomBytes } from "node:crypto";
import { getStorage } from "firebase-admin/storage";
import { MAX_PHOTO_BYTES, PHOTO_TYPE, type Slot } from "./rules";
import { adminApp } from "@/lib/shop/server";

export const MEDIA_BUCKET = "glowvai-38bde-refund-program";
export const UPLOAD_MINUTES = 10;

const bucket = () => getStorage(adminApp()).bucket(process.env.REFUND_PROGRAM_BUCKET || MEDIA_BUCKET);
const folder = (enrolmentId: string): string => `programs/${enrolmentId}/`;

export interface UploadTicket { path: string; url: string; headers: Record<string, string>; expiresAt: number }

export async function uploadTicket(enrolmentId: string, slot: Slot, day: number | null, now: number): Promise<UploadTicket> {
  const contentType = PHOTO_TYPE;
  const range = `1000,${MAX_PHOTO_BYTES}`;
  const path = `${folder(enrolmentId)}${slot === "photo" ? `day-${day}` : slot}-${randomBytes(6).toString("hex")}.jpg`;
  const expiresAt = now + UPLOAD_MINUTES * 60_000;
  const [url] = await bucket().file(path).getSignedUrl({ version: "v4", action: "write", expires: expiresAt, contentType, extensionHeaders: { "x-goog-content-length-range": range } });
  return { path, url, headers: { "Content-Type": contentType, "x-goog-content-length-range": range }, expiresAt };
}

export async function readUrl(path: string, now: number): Promise<string> {
  const [url] = await bucket().file(path).getSignedUrl({ version: "v4", action: "read", expires: now + UPLOAD_MINUTES * 60_000 });
  return url;
}

/** The stored file's size and fingerprint, or null when it never arrived. */
export async function storedFile(path: string): Promise<{ size: number; md5: string; contentType: string } | null> {
  try {
    const [m] = await bucket().file(path).getMetadata();
    return { size: Number(m.size) || 0, md5: String(m.md5Hash ?? ""), contentType: String(m.contentType ?? "") };
  } catch (err) {
    if ((err as { code?: unknown }).code === 404) return null;
    throw err;
  }
}

/** Deletes every file of one enrolment, also uploads that were never finished. Throws when any could not be deleted. */
export async function deleteFolder(enrolmentId: string): Promise<number> {
  if (!/^[A-Za-z0-9-]{6,60}$/.test(enrolmentId)) throw new Error("BAD_ENROLMENT_ID");
  const [files] = await bucket().getFiles({ prefix: folder(enrolmentId) });
  await Promise.all(files.map((f) => f.delete({ ignoreNotFound: true })));
  const [left] = await bucket().getFiles({ prefix: folder(enrolmentId), maxResults: 1 });
  if (left.length > 0) throw new Error("FILES_LEFT");
  return files.length;
}
