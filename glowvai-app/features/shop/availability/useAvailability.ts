// Availability near the customer for the products on screen. Each card asks for its own product; asks made together go out
// as one call. With no pincode chosen nothing is asked and every product counts as available.
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useApp } from '../../../context/useApp';
import { useAddressStore } from '../../commerce/lib/addressStore';
import { fetchAvailability } from './availabilityApi';
import { AvailabilityCache } from './availabilityCache';
import { CACHE_TTL_MS, decideView, normalizePincode, type AvailabilityRequestItem, type AvailabilityView } from './availabilityRules';

export const availabilityCache = new AvailabilityCache((pincode, items) => fetchAvailability(pincode, items));

/** The chosen pincode: the selected saved address (as checkout uses), else the area picked in the header. Null when none. */
export function useDeliveryPincode(): string | null {
  const { currentAddress } = useApp();
  const saved = useAddressStore((s) => s.addresses.find((a) => a.id === s.selectedId)?.pincode);
  return normalizePincode(saved) ?? normalizePincode(currentAddress?.pincode);
}

// Asks for what is missing or older than 60 s, now and when the customer comes back to the tab.
function useAsk(pincode: string | null, rows: readonly AvailabilityRequestItem[]): void {
  useEffect(() => {
    if (!pincode) return undefined;
    const ask = () => {
      if (document.visibilityState !== 'hidden') availabilityCache.request(pincode, rows);
    };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => document.removeEventListener('visibilitychange', ask);
  }, [pincode, rows]);
}

const unknownOnServer = () => 'unknown';
const zeroOnServer = () => 0;

/** One product (and chosen size or shade). Without a variant, any option in stock nearby counts as available. */
export function useProductAvailability(productId: string, variantId?: string | null): AvailabilityView {
  const pincode = useDeliveryPincode();
  const rows = useMemo(() => [{ productId, variantId: variantId ?? null }], [productId, variantId]);
  useAsk(pincode, rows);
  // A string for this product only: a card re-renders when its own answer changes, not on every batch that arrives.
  const answer = useSyncExternalStore(
    availabilityCache.subscribe,
    () => {
      const view = decideView(pincode, availabilityCache.get(pincode, productId, variantId));
      return view.state === 'unavailable' ? view.reason : view.definitive ? 'yes' : 'unknown';
    },
    unknownOnServer,
  );
  return useMemo(
    () => (answer === 'unknown' ? decideView(null, undefined) : decideView(pincode, availabilityCache.get(pincode, productId, variantId))),
    [pincode, productId, variantId, answer],
  );
}

/** Several products at once, for example the lines of a bag. `pincodeOverride` is an address chosen on the current screen. */
export function useAvailability(items: readonly AvailabilityRequestItem[], pincodeOverride?: string | null): { pincode: string | null; viewOf: (productId: string, variantId?: string | null) => AvailabilityView } {
  const chosen = useDeliveryPincode();
  const pincode = normalizePincode(pincodeOverride) ?? chosen;
  // The key stands for the rows, so a new array with the same content does not ask again.
  const key = JSON.stringify(items.map((i) => [i.productId, i.variantId ?? null]));
  const rows = useMemo<AvailabilityRequestItem[]>(() => (JSON.parse(key) as [string, string | null][]).map(([productId, variantId]) => ({ productId, variantId })), [key]);
  useAsk(pincode, rows);
  useSyncExternalStore(availabilityCache.subscribe, availabilityCache.getVersion, zeroOnServer);
  const viewOf = (productId: string, variantId?: string | null) => decideView(pincode, availabilityCache.get(pincode, productId, variantId));
  // A "no" stops the customer here, so it is asked again about once a minute until a store can supply the item.
  const waiting = rows.some((r) => viewOf(r.productId, r.variantId).state === 'unavailable');
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState !== 'hidden') availabilityCache.request(pincode, rows);
    }, CACHE_TTL_MS + 1000);
    return () => clearInterval(timer);
  }, [waiting, pincode, rows]);
  return { pincode, viewOf };
}
