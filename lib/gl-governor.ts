/**
 * A safety net for the 3D sections. While a scene is on screen it watches how fast the page really draws. If the device cannot keep
 * up (a weak phone or laptop), the scenes switch to their plain versions for the rest of the visit, and the choice is remembered
 * for a week so the next visit starts plain too. Fast devices never notice it.
 *
 * Testing: add ?gl=full to the address to keep the 3D scenes always on, or ?gl=lite to see the plain versions.
 */
const KEY = "gv-gl-lite";
const WEEK = 7 * 24 * 3600 * 1000;
const EVENT = "gv-gl-lite";

function override(): "full" | "lite" | "" {
  if (typeof window === "undefined") return "";
  try {
    const v = new URLSearchParams(window.location.search).get("gl");
    return v === "full" || v === "lite" ? v : "";
  } catch {
    return "";
  }
}

/** True when the 3D scenes should not run on this device (slow before, or forced for testing). */
export function isLite(): boolean {
  if (typeof window === "undefined") return false;
  const o = override();
  if (o) return o === "lite";
  try {
    const t = Number(window.localStorage.getItem(KEY) || 0);
    return t > Date.now() - WEEK;
  } catch {
    return false;
  }
}

export function markLite(): void {
  if (override() === "full") return;
  try {
    window.localStorage.setItem(KEY, String(Date.now()));
  } catch {
    /* private mode: the choice lasts for this page only */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Call `fn` when a scene is told to stop (this page or another 3D section decided the device is too slow). */
export function onLite(fn: () => void): () => void {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}

/**
 * Measure the real frame rate while `el` is on screen. After a short warm-up it takes the median gap between frames; a median above
 * `maxMs` (about 28 frames a second) for two checks in a row calls `onSlow` once. Returns a stop function.
 */
export function watchFrames(el: Element, onSlow: () => void, maxMs = 36): () => void {
  if (override() === "full") return () => {};
  let raf = 0;
  let stopped = false;
  let visible = false;
  let last = 0;
  let warm = 0;
  let gaps: number[] = [];
  let strikes = 0;

  const io = new IntersectionObserver(([e]) => {
    visible = !!e?.isIntersecting;
    last = 0;
  });
  io.observe(el);

  const tick = (t: number) => {
    if (stopped) return;
    raf = requestAnimationFrame(tick);
    if (!visible || document.hidden) {
      last = 0;
      return;
    }
    if (last) {
      const dt = t - last;
      if (dt < 500) {
        if (warm < 40) warm++; // the first frames after a scene starts include its set-up work
        else gaps.push(dt);
      }
    }
    last = t;
    if (gaps.length >= 50) {
      const sorted = [...gaps].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)];
      gaps = [];
      strikes = median > maxMs ? strikes + 1 : 0;
      if (strikes >= 2) {
        stopped = true;
        onSlow();
      }
    }
  };
  raf = requestAnimationFrame(tick);
  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
    io.disconnect();
  };
}
