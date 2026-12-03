// Reads and writes of the rider's own application documents. Two document reads per load (application and admin overlay),
// no cache: the application screens do not poll, and the status must be current after the team decides.
import "server-only";
import type { Transaction } from "firebase-admin/firestore";
import { db } from "@/lib/shop/server";
import { applicationIdFor } from "./application";

export type Doc = Record<string, unknown>;

export const applicationRef = (uid: string) => db().collection("riderApplications").doc(applicationIdFor(uid));
export const overlayRef = (uid: string) => db().collection("admin_riders").doc(applicationIdFor(uid));

export async function loadRider(uid: string): Promise<{ app: Doc | null; overlay: Doc | null }> {
  const [app, overlay] = await db().getAll(applicationRef(uid), overlayRef(uid));
  return { app: app.exists ? (app.data() as Doc) : null, overlay: overlay.exists ? (overlay.data() as Doc) : null };
}

export async function loadRiderTx(tx: Transaction, uid: string): Promise<{ app: Doc | null; overlay: Doc | null }> {
  const [app, overlay] = await tx.getAll(applicationRef(uid), overlayRef(uid));
  return { app: app.exists ? (app.data() as Doc) : null, overlay: overlay.exists ? (overlay.data() as Doc) : null };
}
