// Does GlowVai deliver to a pincode right now? The server decides, from two public answers:
//   GET  /api/shop/serviceability        the admin service areas, the same rule the order route applies (NOT_SERVICEABLE)
//   POST /api/shop/catalog/availability  NO_STORE_NEARBY for every product when no switched-on store serves the pincode
// Fail-open, like product availability: when neither gives a definite "no", checkout goes on and the order route decides
// before any payment starts. The fetchers are injected, so this is tested without a browser.
import { fetchAvailability } from '../../shop/availability/availabilityApi';
import { CACHE_TTL_MS, CARD_TAG, DEGRADED_TTL_MS, normalizePincode, type AvailabilityAnswer } from '../../shop/availability/availabilityRules';

export type AreaView =
  | { state: 'none' } // no valid pincode yet
  | { state: 'checking' }
  | { state: 'served' }
  | { state: 'unknown' } // the server could not be asked
  | { state: 'unserved'; message: string };

const NONE: AreaView = { state: 'none' };
const CHECKING: AreaView = { state: 'checking' };
const SERVED: AreaView = { state: 'served' };
const UNKNOWN: AreaView = { state: 'unknown' };

export const NO_STORE_MESSAGE = `${CARD_TAG} right now. Choose another address, or try again later.`;
export const INVALID_PINCODE_MESSAGE = 'Enter a valid 6-digit pincode.';
export const isValidPincode = (pincode: string): boolean => normalizePincode(pincode) !== null;

const refusedMessage = (message: unknown): string => (typeof message === 'string' && message ? `${CARD_TAG}. ${message}` : NO_STORE_MESSAGE);

/** The two answers as one. A definite "no" from either wins; "yes" needs both. */
export function decideArea(area: unknown, probe: AvailabilityAnswer): AreaView {
  const a = area as { ok?: unknown; serviceable?: unknown; message?: unknown } | null;
  if (a?.ok === true && a.serviceable === false) return { state: 'unserved', message: refusedMessage(a.message) };
  const item = probe.degraded ? undefined : probe.items[PROBE_ID];
  if (item?.reason === 'NO_STORE_NEARBY') return { state: 'unserved', message: NO_STORE_MESSAGE };
  return a?.ok === true && a.serviceable === true && item ? SERVED : UNKNOWN;
}

// Not a product: the answer for it is NO_STORE_NEARBY without a store and OUT_OF_STOCK with one, which is all that is read.
export const PROBE_ID = 'area-check';

async function fetchServiceArea(pincode: string): Promise<unknown> {
  const res = await fetch(`/api/shop/serviceability?pincode=${pincode}`, { cache: 'no-store', signal: AbortSignal.timeout(4000) });
  return res.ok ? res.json() : null;
}

export class AreaCheck {
  private readonly entries = new Map<string, { view: AreaView; at: number }>();
  private readonly inflight = new Set<string>();
  private readonly listeners = new Set<() => void>();
  private readonly askArea: (pincode: string) => Promise<unknown>;
  private readonly askStores: (pincode: string) => Promise<AvailabilityAnswer>;
  private readonly now: () => number;

  constructor(askArea: (pincode: string) => Promise<unknown>, askStores: (pincode: string) => Promise<AvailabilityAnswer>, now: () => number = Date.now) {
    this.askArea = askArea;
    this.askStores = askStores;
    this.now = now;
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  /** An expired answer stays visible while a fresh one is fetched. */
  get(pincode: unknown): AreaView {
    const pin = normalizePincode(pincode);
    return pin ? this.entries.get(pin)?.view ?? CHECKING : NONE;
  }

  /** Asks the server when the answer is missing or older than a minute (10 seconds after a failed check). */
  async request(pincode: unknown): Promise<void> {
    const pin = normalizePincode(pincode);
    if (!pin || this.inflight.has(pin)) return;
    const known = this.entries.get(pin);
    if (known && this.now() - known.at < (known.view.state === 'unknown' ? DEGRADED_TTL_MS : CACHE_TTL_MS)) return;
    this.inflight.add(pin);
    const [area, probe] = await Promise.all([this.askArea(pin).catch(() => null), this.askStores(pin).catch(() => ({ items: {}, degraded: true }))]);
    this.inflight.delete(pin);
    this.set(pin, decideArea(area, probe));
  }

  /** Remembers a NOT_SERVICEABLE answer from the order route. False for any other answer. */
  noteRefusal(pincode: string, result: { status: number; data: unknown; error?: string | null }): boolean {
    const pin = normalizePincode(pincode);
    if (!pin || result.status !== 409 || (result.data as { code?: unknown } | null)?.code !== 'NOT_SERVICEABLE') return false;
    this.set(pin, { state: 'unserved', message: refusedMessage(result.error) });
    return true;
  }

  private set(pin: string, view: AreaView): void {
    this.entries.set(pin, { view, at: this.now() });
    this.listeners.forEach((fn) => fn());
  }
}

export const areaCheck = new AreaCheck(fetchServiceArea, (pincode) => fetchAvailability(pincode, [{ productId: PROBE_ID }]));
