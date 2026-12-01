import React, { type ComponentType } from 'react';

// A screen whose code is fetched the first time it opens, so the first paint ships only the shell and the home screen.
// The loader is remembered so the same screen can also be fetched ahead of time (prefetchScreens).
const loaders: Array<() => Promise<unknown>> = [];

export function lazyScreen<K extends string, M extends Record<K, ComponentType<any>>>(load: () => Promise<M>, name: K): ComponentType<any> {
  loaders.push(load);
  return React.lazy(() => load().then((m) => ({ default: m[name] })));
}

// Fetches the screens a customer most likely opens next. It starts at the first touch, scroll or key press (the customer is about
// to move on), or after a long wait, never while the home screen is still settling, so it cannot slow the first screen down.
export function prefetchScreens(loadNext: Array<() => Promise<unknown>>, delayMs = 15000): () => void {
  let cancelled = false;
  let started = false;
  const events = ['pointerdown', 'touchstart', 'keydown', 'scroll'] as const;
  const run = () => {
    if (cancelled || started) return;
    started = true;
    stop();
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const go = () => loadNext.forEach((load, i) => window.setTimeout(() => { if (!cancelled) void load().catch(() => undefined); }, i * 500));
    if (idle) idle(go, { timeout: 3000 });
    else go();
  };
  const timer = window.setTimeout(run, delayMs);
  const stop = () => {
    window.clearTimeout(timer);
    events.forEach((e) => window.removeEventListener(e, run));
  };
  events.forEach((e) => window.addEventListener(e, run, { passive: true, once: true }));
  return () => {
    cancelled = true;
    stop();
  };
}
