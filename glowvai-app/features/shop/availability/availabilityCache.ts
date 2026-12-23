// In-memory answers (60 s per pincode, product and variant) with a batching loader. The fetcher is injected, so this is
// tested without a browser. An id that is queued or on its way is never asked again.
import { FAIL_OPEN, cacheKey, chunkRequests, entriesFromAnswer, isAskableId, isFresh, normalizePincode, type AvailabilityAnswer, type AvailabilityEntry, type AvailabilityRequestItem } from './availabilityRules';

export type AvailabilityFetcher = (pincode: string, items: AvailabilityRequestItem[]) => Promise<AvailabilityAnswer>;

export class AvailabilityCache {
  private readonly fetcher: AvailabilityFetcher;
  private readonly now: () => number;
  private readonly batchMs: number;
  private readonly entries = new Map<string, AvailabilityEntry>();
  private readonly inflight = new Set<string>();
  private readonly queue = new Map<string, { pincode: string; item: AvailabilityRequestItem }>();
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private version = 0;

  constructor(fetcher: AvailabilityFetcher, now: () => number = Date.now, batchMs = 40) {
    this.fetcher = fetcher;
    this.now = now;
    this.batchMs = batchMs;
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  getVersion = (): number => this.version;

  /** An expired answer stays visible while a fresh one is fetched, so a card does not flicker at the 60 s mark. */
  get(pincode: string | null, productId: string, variantId?: string | null): AvailabilityEntry | undefined {
    return pincode ? this.entries.get(cacheKey(pincode, productId, variantId)) : undefined;
  }

  /** Queues what is missing or expired. Asks made within `batchMs` go out together, at most 40 products per call. */
  request(pincode: string | null, items: readonly AvailabilityRequestItem[]): void {
    const pin = normalizePincode(pincode);
    if (!pin) return;
    const now = this.now();
    for (const { productId, variantId } of items) {
      if (!isAskableId(productId)) continue;
      const key = cacheKey(pin, productId, variantId);
      if (isFresh(this.entries.get(key), now) || this.inflight.has(key) || this.queue.has(key)) continue;
      this.queue.set(key, { pincode: pin, item: { productId, variantId: variantId ?? null } });
    }
    if (this.queue.size > 0 && !this.timer) this.timer = setTimeout(() => void this.flush(), this.batchMs);
  }

  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const byPin = new Map<string, AvailabilityRequestItem[]>();
    for (const [key, { pincode, item }] of this.queue) {
      this.inflight.add(key);
      byPin.set(pincode, [...(byPin.get(pincode) ?? []), item]);
    }
    this.queue.clear();
    await Promise.all([...byPin].flatMap(([pincode, rows]) => chunkRequests(rows).map((chunk) => this.load(pincode, chunk))));
  }

  private async load(pincode: string, chunk: AvailabilityRequestItem[]): Promise<void> {
    const answer = await this.fetcher(pincode, chunk).catch(() => FAIL_OPEN);
    for (const [key, entry] of entriesFromAnswer(chunk, pincode, answer, this.now())) {
      this.entries.set(key, entry);
      this.inflight.delete(key);
    }
    this.version += 1;
    this.listeners.forEach((fn) => fn());
  }
}
