"use client";

// Stale-while-revalidate for the vendor list screens. The last good answer (kept by the API client) shows at once while
// a fresh one loads. A full-page error is only needed when there is nothing to show: `data === null && status === "error"`.
import { useCallback, useEffect, useRef, useState } from "react";
import { peekCached } from "../api";
import { messageFor } from "./copy";

export interface SwrState<T> {
  data: T | null;
  /** "loading": nothing to show yet. "ok": data shown (maybe being refreshed, see `refreshing`). "error": newest try failed. */
  status: "loading" | "ok" | "error";
  error: string | null;
  refreshing: boolean;
  reload: () => void;
}

/** `path` is the cache key, as given to vendorFetch (for example "/payouts"). `fetcher` must call that same path. */
export function useSwr<T>(path: string, fetcher: () => Promise<T>): SwrState<T> {
  const [data, setData] = useState<T | null>(() => peekCached<T>(path) ?? null);
  const [status, setStatus] = useState<SwrState<T>["status"]>(() => (peekCached<T>(path) ? "ok" : "loading"));
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const alive = useRef(true);

  const load = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const res = await fetcherRef.current();
      if (!alive.current) return;
      setData(res);
      setStatus("ok");
    } catch (err) {
      if (!alive.current) return;
      setError(messageFor(err));
      setStatus((s) => (s === "ok" ? "ok" : "error"));
    } finally {
      if (alive.current) setRefreshing(false);
    }
  }, []);

  const firstPath = useRef(path);
  useEffect(() => {
    alive.current = true;
    if (firstPath.current !== path) {
      // A different key (for example 7 days instead of 30): start from that key's last answer, if any.
      firstPath.current = path;
      const cached = peekCached<T>(path) ?? null;
      setData(cached);
      setStatus(cached ? "ok" : "loading");
    }
    void load();
    return () => {
      alive.current = false;
    };
  }, [load, path]);

  return { data, status, error, refreshing, reload: () => void load() };
}
