// New-offer alert rules for the vendor portal (pure; the provider plays the sound and shows the banner).
// The first successful load only records the offers already waiting (no alert on opening the page). After that, every
// offer id not seen before raises one alert. A refresh that returns the same offers again never alerts twice.
import type { OrderBook } from "./merge";

export const SOUND_KEY = "gv-vendor-sound";

export function offerIdsOf(book: OrderBook): string[] {
  return Object.values(book)
    .filter((o) => o.isOffer && !o.cancelled)
    .map((o) => o.orderId);
}

/** Offer ids in `book` that are not in `seen`. `seen` null means nothing was loaded yet: no alert, just record. */
export function newOffers(seen: ReadonlySet<string> | null, book: OrderBook): { fresh: string[]; seen: Set<string> } {
  const ids = offerIdsOf(book);
  const next = new Set(seen ?? []);
  const fresh = seen === null ? [] : ids.filter((id) => !seen.has(id));
  for (const id of ids) next.add(id);
  return { fresh, seen: next };
}

/** Connection banner: shown when the browser is offline or at least one refresh failed. */
export function connectionState(input: { browserOnline: boolean; failures: number }): "ok" | "offline" | "reconnecting" {
  if (!input.browserOnline) return "offline";
  return input.failures > 0 ? "reconnecting" : "ok";
}

export const connectionText = (s: "offline" | "reconnecting"): string =>
  s === "offline"
    ? "You are offline. Orders you have already loaded stay here; we will reconnect when your phone is back online."
    : "Reconnecting… new orders may be delayed. We keep trying.";
