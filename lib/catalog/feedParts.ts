// Cuts the saved catalogue snapshot into Firestore-sized pieces and joins them again. Pure, so it can be tested alone.
import { createHash } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";

export const PART_BYTES = 900_000; // below Firestore's 1 MiB document limit
export const MAX_PARTS = 10; // one batch stays below Firestore's 10 MiB request limit
const MAX_TEXT_BYTES = 100_000_000;

export interface StoredPart {
  build: string;
  parts: number;
  data: Uint8Array;
}

/** The pieces to store, or null when the snapshot is too large to share (each instance then reads for itself). */
export function packParts(text: string, partBytes = PART_BYTES): StoredPart[] | null {
  const zipped = gzipSync(text);
  const parts = Math.ceil(zipped.length / partBytes);
  if (parts > MAX_PARTS) return null;
  const build = createHash("sha1").update(zipped).digest("hex");
  return Array.from({ length: parts }, (_, i) => ({ build, parts, data: zipped.subarray(i * partBytes, (i + 1) * partBytes) }));
}

/** The text again, or null when a piece is missing or belongs to another build. */
export function unpackParts(parts: (StoredPart | undefined)[]): string | null {
  const first = parts[0];
  if (!first || first.parts !== parts.length) return null;
  if (!parts.every((p) => p && p.build === first.build && p.data instanceof Uint8Array)) return null;
  const zipped = Buffer.concat(parts.map((p) => p!.data));
  if (createHash("sha1").update(zipped).digest("hex") !== first.build) return null;
  return gunzipSync(zipped, { maxOutputLength: MAX_TEXT_BYTES }).toString("utf8");
}
