// Loads the Google Maps JavaScript API in the browser, once, only when a map is about to be shown. Google Maps is the
// only map the site uses. The key is a browser key restricted to glowvai.in (NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY). With no
// key, or when the script is blocked or fails, the promise rejects and the screen shows its manual address form instead.
import { mapsKeyFrom, mapsScriptUrl } from '../../features/orders/trackingMapRules';

// Only the parts of the API this site uses are typed; the rest stays loose on purpose.
export type GoogleMapsApi = any;
export interface MapsWindow {
  google?: { maps?: GoogleMapsApi };
  gm_authFailure?: () => void;
}
export interface MapsDocument {
  createElement: (tag: 'script') => HTMLScriptElement;
  head: { appendChild: (node: HTMLScriptElement) => unknown };
}

export const MAPS_LOAD_TIMEOUT_MS = 12_000;

/** The first usable key out of the values given (browser key first). Null when none is a real key. */
export function pickMapsKey(...raw: Array<string | undefined | null>): string | null {
  for (const value of raw) {
    const key = mapsKeyFrom(value);
    if (key) return key;
  }
  return null;
}

// Next.js only inlines NEXT_PUBLIC_* values written out in full, so each is read here by its exact name.
export const BROWSER_MAPS_KEY = pickMapsKey(process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY, process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY);

let shared: Promise<GoogleMapsApi> | null = null;

export interface LoadOptions {
  win?: MapsWindow;
  doc?: MapsDocument;
  timeoutMs?: number;
}

export function loadGoogleMaps(key: string | null = BROWSER_MAPS_KEY, options: LoadOptions = {}): Promise<GoogleMapsApi> {
  const win = options.win ?? (typeof window === 'undefined' ? undefined : (window as unknown as MapsWindow));
  const doc = options.doc ?? (typeof document === 'undefined' ? undefined : (document as unknown as MapsDocument));
  if (!win || !doc) return Promise.reject(new Error('maps-no-browser'));
  if (win.google?.maps?.Map) return Promise.resolve(win.google.maps);
  if (!key) return Promise.reject(new Error('maps-no-key'));
  if (shared) return shared;

  const timeoutMs = options.timeoutMs ?? MAPS_LOAD_TIMEOUT_MS;
  shared = new Promise<GoogleMapsApi>((resolve, reject) => {
    const script = doc.createElement('script');
    let done = false;
    const finish = (error: Error | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (error) {
        shared = null; // a later attempt may try again (the person may have switched network or unblocked the script)
        script.remove?.();
        reject(error);
      } else {
        resolve(win.google!.maps);
      }
    };
    const timer = setTimeout(() => finish(new Error('maps-timeout')), timeoutMs);
    // Google calls this when the key is refused (wrong referrer, billing off).
    win.gm_authFailure = () => finish(new Error('maps-auth'));
    script.src = mapsScriptUrl(key);
    script.async = true;
    script.onload = () => (win.google?.maps?.Map ? finish(null) : finish(new Error('maps-missing')));
    script.onerror = () => finish(new Error('maps-script'));
    doc.head.appendChild(script);
  });
  return shared;
}

/** Test hook: forget the shared attempt. */
export function resetMapsLoader(): void {
  shared = null;
}
