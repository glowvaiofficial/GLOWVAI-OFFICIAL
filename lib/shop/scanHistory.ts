// Skin scan history kept on the server, only for people who switch it on in the app. Numbers only: no photo is ever
// stored here. One small record per scan under users/{uid}/scanHistory (so account erasure removes it too), kept 90 days.
// Pure checks live in this file so they can be unit tested without Firestore.

export const SKIN_TYPES = ["oily", "dry", "combination", "normal", "uncertain"] as const;
export const HISTORY_RETENTION_DAYS = 90;
export const MAX_ENTRIES_RETURNED = 60;
export const MAX_ENTRIES_KEPT = 120;
const CONCERN_KEY = /^[a-z_]{2,32}$/;
const SCAN_ID = /^[A-Za-z0-9_-]{4,60}$/;

export interface HistoryEntry {
  scanId: string;
  savedAt: number;
  skinScore: number | null;
  skinType: (typeof SKIN_TYPES)[number];
  concerns: { key: string; score: number }[];
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Checks one scan summary from the app. Returns null when anything is off (nothing is guessed or repaired). */
export function parseEntry(body: unknown, now: number = Date.now()): HistoryEntry | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (typeof b.scanId !== "string" || !SCAN_ID.test(b.scanId)) return null;
  const skinType = SKIN_TYPES.find((t) => t === b.skinType);
  if (!skinType) return null;
  let skinScore: number | null = null;
  if (b.skinScore !== null && b.skinScore !== undefined) {
    if (!isNum(b.skinScore) || b.skinScore < 0 || b.skinScore > 100) return null;
    skinScore = Math.round(b.skinScore);
  }
  if (!Array.isArray(b.concerns) || b.concerns.length > 12) return null;
  const concerns: HistoryEntry["concerns"] = [];
  for (const c of b.concerns) {
    if (!c || typeof c !== "object") return null;
    const { key, score } = c as Record<string, unknown>;
    if (typeof key !== "string" || !CONCERN_KEY.test(key) || !isNum(score) || score < 0 || score > 1) return null;
    concerns.push({ key, score: Math.round(score * 1000) / 1000 });
  }
  // The phone's clock is only trusted a little: a time in the future or older than the history is kept is
  // replaced with now. Scans from the last 90 days keep their own date, so a backup switched on later is in the right order.
  const savedAt = isNum(b.savedAt) && b.savedAt <= now + 60_000 && b.savedAt > now - HISTORY_RETENTION_DAYS * 86_400_000 ? Math.round(b.savedAt) : now;
  return { scanId: b.scanId, savedAt, skinScore, skinType, concerns };
}

export function expireAtFor(savedAt: number): number {
  return savedAt + HISTORY_RETENTION_DAYS * 86_400_000;
}
