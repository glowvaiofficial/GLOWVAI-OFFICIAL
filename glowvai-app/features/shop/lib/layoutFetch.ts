// One request for the homepage layout, shared by everyone who asks for it at the same time. The maintenance gate and the
// home screen both read /api/shop/layout when the shop opens; they used to send two requests (two copies of the reply).
// Also picks up the request the page started in its own HTML (window.__gvLayout, see app/shop/[[...slug]]/page.tsx), so the
// reply is already on its way while the app code is still loading.

type Early = { url: string; p: Promise<unknown> };
declare global {
  interface Window {
    __gvLayout?: Early;
  }
}

const SHARE_MS = 2000;
const inflight = new Map<string, { at: number; p: Promise<unknown> }>();

const request = (url: string): Promise<unknown> =>
  fetch(url, { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null));

// The layout reply (parsed JSON, or null on failure) for a layout address. Calls within two seconds share one request.
export function fetchLayoutJson(url: string): Promise<unknown> {
  const now = Date.now();
  const hit = inflight.get(url);
  if (hit && now - hit.at < SHARE_MS) return hit.p;
  let p: Promise<unknown> | undefined;
  try {
    const early = typeof window !== 'undefined' ? window.__gvLayout : undefined;
    if (early && early.url === url) {
      p = early.p;
      window.__gvLayout = undefined;
    }
  } catch {
    // No early request.
  }
  const shared = (p ?? request(url)).catch(() => null);
  inflight.set(url, { at: now, p: shared });
  return shared;
}
