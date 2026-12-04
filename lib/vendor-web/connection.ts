// How the vendor website is doing on the network, as one small shared state. The API client reports into it; the top
// bar shows it as a chip ("Offline - reconnecting...", "Slow connection..."). Pure helpers are exported for tests.

"use client";

import { useSyncExternalStore } from "react";

export type ConnectionState = "ok" | "slow" | "offline" | "limited";

export const SLOW_AFTER_MS = 4_000;
export const MAX_RETRY_AFTER_MS = 15_000;

/** Exponential backoff with jitter: about 0.5 s, 1 s, 2 s. `random` is injectable for tests (0..1). */
export function backoffDelay(attempt: number, random: () => number = Math.random): number {
  const base = 500 * 2 ** Math.max(0, attempt);
  return Math.round(base * (0.75 + random() * 0.5));
}

/** Retry-After as milliseconds: seconds or an HTTP date. Capped, never negative, 0 when absent or unreadable. */
export function parseRetryAfter(header: string | null | undefined, now: number = Date.now()): number {
  if (!header) return 0;
  const t = header.trim();
  let ms = 0;
  if (/^\d+(\.\d+)?$/.test(t)) ms = Number(t) * 1000;
  else {
    const at = Date.parse(t);
    if (Number.isFinite(at)) ms = at - now;
  }
  return Math.min(MAX_RETRY_AFTER_MS, Math.max(0, Math.round(ms)));
}

/** Statuses worth another try for a GET: the server or a proxy had a hiccup (0 is a network failure). */
export function isRetryableStatus(status: number): boolean {
  return status === 0 || status === 502 || status === 503 || status === 504;
}

export const CONNECTION_TEXT: Record<Exclude<ConnectionState, "ok">, string> = {
  offline: "Offline - reconnecting...",
  slow: "Slow connection...",
  limited: "Busy - retrying shortly...",
};

interface Snapshot {
  state: ConnectionState;
  /** Epoch ms until which new GETs wait (after a 429). */
  blockedUntil: number;
}

let snap: Snapshot = { state: "ok", blockedUntil: 0 };
let slowCount = 0;
const listeners = new Set<() => void>();
let wired = false;

function commit(next: Snapshot): void {
  if (next.state === snap.state && next.blockedUntil === snap.blockedUntil) return;
  snap = next;
  listeners.forEach((l) => l());
}

function wireBrowser(): void {
  if (wired || typeof window === "undefined") return;
  wired = true;
  window.addEventListener("offline", () => commit({ ...snap, state: "offline" }));
  window.addEventListener("online", () => commit({ ...snap, state: snap.state === "offline" ? "ok" : snap.state }));
  if (!navigator.onLine) commit({ ...snap, state: "offline" });
}

export function reportOk(): void {
  slowCount = 0;
  commit({ ...snap, state: typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "ok" });
}
export function reportOffline(): void {
  slowCount = 0;
  commit({ ...snap, state: "offline" });
}
export function reportLimited(waitMs: number): void {
  commit({ state: "limited", blockedUntil: Date.now() + waitMs });
}
/** A request has been running longer than SLOW_AFTER_MS (true) or finished (false). */
export function reportSlow(on: boolean): void {
  slowCount = Math.max(0, slowCount + (on ? 1 : -1));
  if (slowCount > 0 && snap.state === "ok") commit({ ...snap, state: "slow" });
  else if (slowCount === 0 && snap.state === "slow") commit({ ...snap, state: "ok" });
}
/** Milliseconds a new GET should wait because of an earlier 429. */
export function blockedFor(now: number = Date.now()): number {
  return Math.max(0, snap.blockedUntil - now);
}

const subscribe = (l: () => void) => {
  wireBrowser();
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useConnection(): ConnectionState {
  return useSyncExternalStore(subscribe, () => snap.state, () => "ok" as ConnectionState);
}
