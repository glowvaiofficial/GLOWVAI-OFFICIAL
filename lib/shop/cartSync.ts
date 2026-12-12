// The customer's bag saved to their account, so it follows them to another phone. Pure rules; the route reads and writes.
// Only product ids, variant ids and quantities are stored. Prices, names and stock are always read live when the bag is shown.
import { lineKeyOf, parseCartLines } from "./variants";

export const CART_SYNC_MAX_LINES = 20;
export const CART_SYNC_MAX_QTY = 10;

export interface SyncedLine {
  productId: string;
  variantId: string | null;
  quantity: number;
}

export type CartPutDecision =
  | { kind: "invalid"; error: string }
  | { kind: "write"; lines: SyncedLine[] }
  | { kind: "conflict" };

// A write carries the version of the saved bag it was based on. If the saved bag moved on (another phone changed it),
// the write is refused with the current bag and the app merges. Nothing is overwritten silently.
export function decideCartPut(body: unknown, storedUpdatedAt: number): CartPutDecision {
  const b = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  if (!Array.isArray(b.lines)) return { kind: "invalid", error: "Send the bag as a list of items." };
  if (b.lines.length > CART_SYNC_MAX_LINES * 2) return { kind: "invalid", error: "That bag is too big." };
  const base = Number(b.baseUpdatedAt);
  if (!Number.isFinite(base) || base < 0) return { kind: "invalid", error: "Missing bag version." };
  if (storedUpdatedAt > base) return { kind: "conflict" };
  const parsed = parseCartLines(b.lines, CART_SYNC_MAX_QTY);
  if (!parsed.ok) return { kind: "invalid", error: parsed.error };
  return { kind: "write", lines: parsed.lines.slice(0, CART_SYNC_MAX_LINES) };
}

// Reads the stored document back into clean lines. Anything malformed is dropped, never trusted.
export function readStoredLines(data: unknown): SyncedLine[] {
  const raw = data && typeof data === "object" ? (data as { lines?: unknown }).lines : undefined;
  if (!Array.isArray(raw)) return [];
  const parsed = parseCartLines(raw, CART_SYNC_MAX_QTY);
  return parsed.ok ? parsed.lines.slice(0, CART_SYNC_MAX_LINES) : [];
}

export const lineKeysOf = (lines: SyncedLine[]): string[] => lines.map((l) => lineKeyOf(l.productId, l.variantId));
