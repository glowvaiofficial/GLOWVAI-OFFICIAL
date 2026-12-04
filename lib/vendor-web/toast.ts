"use client";

// One small toast stack for the vendor website: at most 3 at a time, each gone after 5 s. Screens call showToast();
// <ToastHost> (in the shell) renders them in an aria-live region.
import { useSyncExternalStore } from "react";

export interface ToastItem {
  id: number;
  tone: "success" | "error";
  message: string;
}

export const TOAST_MS = 5_000;
export const TOAST_MAX = 3;

let items: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function dismissToast(id: number): void {
  items = items.filter((t) => t.id !== id);
  emit();
}

export function showToast(message: string, tone: "success" | "error" = "success"): void {
  if (!message) return;
  // The same message twice in a row is one toast.
  if (items.some((t) => t.message === message && t.tone === tone)) return;
  const id = nextId++;
  items = [...items, { id, tone, message }].slice(-TOAST_MAX);
  emit();
  if (typeof window !== "undefined") window.setTimeout(() => dismissToast(id), TOAST_MS);
}

/** For tests. */
export function resetToasts(): void {
  items = [];
  emit();
}
export function currentToasts(): ToastItem[] {
  return items;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useToasts(): ToastItem[] {
  return useSyncExternalStore(subscribe, () => items, () => [] as ToastItem[]);
}
