// Plain-language copy for each application state. Pure, so the same words appear on every screen.
import type { RiderStateName } from "../rider/state";

export type ChipTone = "ok" | "warn" | "bad" | "info" | "neutral";

export const STATE_COPY: Record<RiderStateName, { label: string; tone: ChipTone; summary: string }> = {
  NO_APPLICATION: { label: "Not started", tone: "neutral", summary: "Tell us about yourself and your vehicle to start delivering for GlowVai." },
  SUBMITTED: { label: "Submitted", tone: "info", summary: "We have your application and will review it soon." },
  UNDER_REVIEW: { label: "Under review", tone: "info", summary: "Our team is checking your details and documents. You cannot edit the application while it is being reviewed." },
  DOCUMENTS_REQUESTED: { label: "Documents needed", tone: "warn", summary: "Our team needs a few more things before we can approve you." },
  REJECTED: { label: "Not approved", tone: "bad", summary: "We could not approve this application. You can change it and send it again." },
  APPROVED: { label: "Approved", tone: "ok", summary: "You are approved. Go on duty to start getting deliveries." },
  SUSPENDED: { label: "Suspended", tone: "bad", summary: "Your delivery account is suspended. You cannot go on duty right now." },
};

export const canEditApplication = (state: RiderStateName | null | undefined): boolean =>
  state === "NO_APPLICATION" || state === "SUBMITTED" || state === "DOCUMENTS_REQUESTED" || state === "REJECTED";

export function formatIst(ms: number | null | undefined): string {
  if (!ms) return "";
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}
