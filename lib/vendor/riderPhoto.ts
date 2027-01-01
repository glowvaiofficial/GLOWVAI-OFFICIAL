// The rider's own profile photo (the "selfie" of the application), for the store whose order the rider carries. Never the photo
// with the ID or any other document.
import "server-only";
import { applicationRef } from "@/lib/rider/store";

const KEEP_MS = 10 * 60_000;
const cache = new Map<string, { at: number; photo: { mime: string; bytes: Buffer } | null }>();

export async function riderSelfie(partnerId: string, now = Date.now()): Promise<{ mime: string; bytes: Buffer } | null> {
  const hit = cache.get(partnerId);
  if (hit && now - hit.at < KEEP_MS) return hit.photo;
  try {
    const url = (await applicationRef(partnerId).collection("documents").doc("selfie").get()).get("dataUrl");
    const m = typeof url === "string" ? /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(url) : null;
    const photo = m ? { mime: m[1], bytes: Buffer.from(m[2], "base64") } : null;
    if (cache.size >= 50) cache.delete(cache.keys().next().value as string);
    cache.set(partnerId, { at: now, photo });
    return photo;
  } catch {
    return null;
  }
}
