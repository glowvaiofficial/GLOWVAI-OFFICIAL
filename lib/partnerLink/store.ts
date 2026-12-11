import "server-only";
import { adminAuth, db } from "@/lib/shop/server";
import { LINK_COLLECTION, linkDocId, maskEmail, type PartnerRole } from "./rules";

const APPLICATIONS: Record<PartnerRole, string> = { vendor: "vendorApplications", rider: "riderApplications" };

/** True when this Firebase account owns an application of this role (the apps' own "is this a partner" test). */
export async function hasApplication(role: PartnerRole, uid: string): Promise<boolean> {
  const snap = await db().collection(APPLICATIONS[role]).where("applicantUid", "==", uid).limit(1).get();
  return !snap.empty;
}

export async function linkedPartnerUid(role: PartnerRole, e164: string): Promise<string | undefined> {
  const snap = await db().collection(LINK_COLLECTION).doc(linkDocId(role, e164)).get();
  const uid = snap.exists ? snap.data()?.partnerUid : undefined;
  return typeof uid === "string" && uid ? uid : undefined;
}

/** The last four digits of the phone linked to this partner account, or "" when none is linked. */
export async function linkedPhoneLast4(role: PartnerRole, partnerUid: string): Promise<string> {
  try {
    const snap = await db().collection(LINK_COLLECTION).where("partnerUid", "==", partnerUid).where("role", "==", role).limit(1).get();
    const v = snap.empty ? "" : snap.docs[0].data().phoneLast4;
    return typeof v === "string" && /^\d{4}$/.test(v) ? v : "";
  } catch {
    return ""; // a missing index or a brief outage must never break the account screen
  }
}

export async function saveLink(role: PartnerRole, e164: string, partnerUid: string, phoneUid: string): Promise<void> {
  await db().collection(LINK_COLLECTION).doc(linkDocId(role, e164)).set({
    role,
    partnerUid,
    phoneUid,
    phoneLast4: e164.slice(-4),
    createdAt: Date.now(),
  });
}

/** An existing application of this role whose contact number is this phone, owned by a different account that signs in by email. */
export async function findAccountHint(role: PartnerRole, e164: string, phoneUid: string): Promise<{ maskedEmail: string } | null> {
  const snap = await db().collection(APPLICATIONS[role]).where("contactNumber", "==", e164).limit(5).get();
  for (const doc of snap.docs) {
    const uid = doc.data().applicantUid;
    if (typeof uid !== "string" || uid === phoneUid) continue;
    try {
      const user = await adminAuth().getUser(uid);
      if (user.email) return { maskedEmail: maskEmail(user.email) };
    } catch {
      // A deleted account is not a hint.
    }
  }
  return null;
}
