import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { cleanCategories, DEFAULT_CATEGORIES, type CategoryNode } from "./categories";

let cache: { at: number; value: CategoryNode[] } | null = null;

/** The category tree from the admin document, cached for 60 s. An unreadable document gives the default tree. */
export async function readCategories(store: Firestore, now = Date.now()): Promise<CategoryNode[]> {
  if (cache && now - cache.at < 60_000) return cache.value;
  let value: CategoryNode[] = DEFAULT_CATEGORIES.map((c) => ({ ...c, subcategories: c.subcategories.map((s) => ({ ...s })) }));
  try {
    const snap = await store.collection("admin_config").doc("categories").get();
    value = cleanCategories(snap.exists ? snap.data() : null);
  } catch {
    // Keep the default tree.
  }
  cache = { at: now, value };
  return value;
}
