// Circuit breaker for outside services that have a fallback (Google routes and places). After `failures` misses in a row
// the service is skipped for `restMs`, so a broken service cannot make every screen wait for its timeout. One call is then
// let through to test it. Kept per server instance. Not used for payments: those must always be tried.
export interface Breaker {
  /** False while the service is resting. */
  allows(now?: number): boolean;
  ok(): void;
  fail(now?: number): void;
}

export function createBreaker(opts: { failures: number; restMs: number }): Breaker {
  let misses = 0;
  let restUntil = 0;
  return {
    allows(now = Date.now()) {
      if (now < restUntil) return false;
      // The rest is over: this call is the test. Others keep skipping until it reports back or another rest passes.
      if (misses >= opts.failures) restUntil = now + opts.restMs;
      return true;
    },
    ok() {
      misses = 0;
      restUntil = 0;
    },
    fail(now = Date.now()) {
      misses += 1;
      if (misses >= opts.failures) restUntil = now + opts.restMs;
    },
  };
}
