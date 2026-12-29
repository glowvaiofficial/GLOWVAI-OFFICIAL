// Pays an approved Refund Program claim into the customer's GlowVai Money: the credit, the claim and the program close together.
import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { planMoney } from "@/lib/shop/money";
import { firestoreRepo, wrapTx } from "@/lib/shop/growth/firestoreRepo";
import { closePatch, readEnrolment } from "./rules";
import { AUDIT, CLAIMS, ENROLMENTS } from "./store";

export type CreditResult = { ok: true; duplicate: boolean; amount: number } | { ok: false; code: string; error: string };

export async function creditClaim(store: Firestore, claimId: string, actor: string, now: number): Promise<CreditResult> {
  const repo = firestoreRepo(store);
  const claimRef = store.collection(CLAIMS).doc(claimId);
  const enrolRef = store.collection(ENROLMENTS).doc(claimId);
  return store.runTransaction(async (tx): Promise<CreditResult> => {
    const claim = (await tx.get(claimRef)).data();
    const enrol = (await tx.get(enrolRef)).data();
    if (!claim || !enrol) return { ok: false, code: "NOT_FOUND", error: "The claim was not found." };
    const amount = Number(claim.amount);
    if (claim.status === "STORE_CREDIT") return { ok: true, duplicate: true, amount };
    if (claim.status !== "APPROVED") return { ok: false, code: "NOT_APPROVED", error: "Only an approved claim can be paid." };
    if (!(amount > 0) || amount > Number(claim.refundable)) return { ok: false, code: "BAD_AMOUNT", error: "The approved amount is not valid." };
    const uid = String(claim.uid);
    const plan = await planMoney(wrapTx(tx, store), (p) => repo.ref(p), uid, { type: "CREDIT", source: "REFUND", paise: Math.round(amount * 100), key: `refund-program:${claimId}`, reason: "Glowvai Refund Program", orderId: String(claim.orderId), now });
    if (!plan.ok) return { ok: false, code: "CREDIT_FAILED", error: "The credit could not be added." };
    plan.commit();
    tx.update(claimRef, { status: "STORE_CREDIT", paidAt: now, paidBy: actor, updatedAt: now });
    const close = closePatch(readEnrolment(claimId, enrol), "COMPLETED", now);
    tx.update(enrolRef, { ...close, refundUsed: true, nextLookAt: close.mediaDeleteAt, updatedAt: now });
    tx.create(store.collection(AUDIT).doc(), { action: "store_credit_added", enrolmentId: claimId, actor, detail: `₹${amount}`, at: now });
    return { ok: true, duplicate: false, amount };
  });
}
