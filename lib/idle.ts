/**
 * Run `fn` when the browser is idle (or soon after, as a fallback). The 3D scenes use it to build their meshes and shaders
 * between frames instead of in the middle of a scroll, so starting a scene does not freeze the page.
 * Returns a function that cancels the wait.
 */
export function runIdle(fn: () => void, timeout = 900): () => void {
  if (typeof window === "undefined") return () => {};
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (n: number) => void };
  if (typeof w.requestIdleCallback === "function") {
    const id = w.requestIdleCallback(fn, { timeout });
    return () => w.cancelIdleCallback?.(id);
  }
  const id = window.setTimeout(fn, 80);
  return () => window.clearTimeout(id);
}
