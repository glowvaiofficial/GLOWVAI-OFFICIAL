// The signed-in rider account for the whole tab: Firebase Auth state plus GET /api/rider/account, loaded once and shared by
// every account screen. Never polled: it reloads only when a screen calls refresh() or this tab changes the application.
"use client";

import { useEffect, useSyncExternalStore } from "react";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { riderFetch } from "./api";
import { riderAuth } from "./firebase";
import type { RiderMe } from "../rider/state";

export interface RiderAccount {
  uid: string;
  email: string;
  emailVerified: boolean;
}

type Phase = "loading" | "signed-out" | "signed-in";
interface Store {
  phase: Phase;
  user: User | null;
  data: { uid: string; account: RiderAccount; me: RiderMe } | null;
  error: string | null;
  code: string | null;
  inflight: boolean;
}
const EMPTY: Store = { phase: "loading", user: null, data: null, error: null, code: null, inflight: false };
let store: Store = EMPTY;
const listeners = new Set<() => void>();
let listening = false;
let inflight: Promise<void> | null = null;

function set(patch: Partial<Store>) {
  store = { ...store, ...patch };
  listeners.forEach((l) => l());
}

function load(force: boolean): Promise<void> {
  const user = store.user;
  if (!user) return Promise.resolve();
  if (!force && store.data?.uid === user.uid) return Promise.resolve();
  if (inflight) return inflight;
  set({ inflight: true });
  inflight = riderFetch<{ account: RiderAccount; rider: RiderMe }>("/account")
    .then((res) => set({ data: { uid: user.uid, account: res.account, me: res.rider }, error: null, code: null }))
    .catch((err: { message?: string; code?: string }) => set({ error: err.message || "Something went wrong.", code: err.code || "INTERNAL" }))
    .finally(() => {
      inflight = null;
      set({ inflight: false });
    });
  return inflight;
}

function listen() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  onAuthStateChanged(riderAuth(), (user) => {
    if (!user) return set({ phase: "signed-out", user: null, data: null, error: null, code: null });
    set({ phase: "signed-in", user, ...(user.uid === store.user?.uid ? {} : { data: null, error: null, code: null }) });
    void load(false);
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function useRiderSession() {
  const s = useSyncExternalStore(subscribe, () => store, () => EMPTY);
  useEffect(() => {
    listen();
  }, []);
  const mine = s.user && s.data?.uid === s.user.uid ? s.data : null;
  return {
    phase: s.phase,
    user: s.user,
    account: mine?.account ?? null,
    me: mine?.me ?? null,
    loading: s.phase === "loading" || s.inflight,
    error: s.error,
    code: s.code,
    refresh: async () => {
      const user = store.user ?? riderAuth().currentUser;
      if (!user) return;
      await user.getIdToken(true).catch(() => undefined);
      await load(true);
    },
  };
}

export function setRiderMe(me: RiderMe): void {
  if (store.data) set({ data: { ...store.data, me } });
}

export async function signOutRider(): Promise<void> {
  set({ data: null, error: null, code: null });
  await signOut(riderAuth());
}
