// Slow-step log: one line per step that took longer than SLOW_MS, with the step name and the milliseconds only (no ids,
// no codes, no personal data). It shows where a slow request spends its time.
const SLOW_MS = 700;

export async function timed<T>(label: string, work: () => Promise<T>): Promise<T> {
  const start = Date.now();
  try {
    return await work();
  } finally {
    const ms = Date.now() - start;
    if (ms >= SLOW_MS) console.warn(`[timing] ${label} ${ms} ms`);
  }
}

/** Runs follow-up work after the answer has gone back to the app (or right away outside a request). Never throws. */
export async function runAfter(label: string, work: () => Promise<unknown>): Promise<void> {
  const safe = () => timed(label, work).then(() => undefined, (err: unknown) => console.error(`[after] ${label} failed`, String((err as { code?: unknown })?.code ?? "unknown")));
  try {
    const { after } = await import("next/server");
    after(safe);
  } catch {
    await safe();
  }
}
