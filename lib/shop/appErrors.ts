// Crashes and broken screens reported by the three apps: cleaned so they carry no personal data, and grouped so one fault is
// one alert however many phones hit it. Pure, so the tests load it directly.
import { createHash } from "node:crypto";

type Doc = Record<string, unknown>;
export const APPS = { customer: "Customer app", vendor: "Vendor app", rider: "Rider app" } as const;
export type AppKey = keyof typeof APPS;

export interface AppError {
  app: AppKey;
  build: string;
  screen: string;
  message: string;
  fatal: boolean;
  /** The same fault on the same app and build has the same id. */
  id: string;
}

/** Removes links, addresses, ids and long numbers: what is left says which fault it is, not whose phone it was. */
export function cleanText(v: unknown, max: number): string {
  return (typeof v === "string" ? v : "")
    .slice(0, 2000)
    .replace(/https?:\/\/\S+/gi, "[link]")
    .replace(/\S+@\S+/g, "[email]")
    .replace(/\b(?=\w*\d)[\w-]{16,}\b/g, "[id]")
    .replace(/\bGV-[A-Z0-9-]+/gi, "[order]")
    .replace(/\+?\d[\d\s-]{4,}\d/g, "[number]")
    .replace(/[\u0000-\u001f<>]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export function parseAppError(body: unknown): AppError | null {
  const b = (body && typeof body === "object" ? body : {}) as Doc;
  if (typeof b.app !== "string" || !Object.prototype.hasOwnProperty.call(APPS, b.app)) return null;
  const message = cleanText(b.message, 160);
  if (message.length < 3) return null;
  const app = b.app as AppKey;
  const build = /^\d{1,6}$/.test(String(b.build)) ? String(b.build) : "?";
  const screen = cleanText(b.screen, 60).replace(/[^\w /()[\]-]/g, "");
  const id = `APP__${app}__${build}__${createHash("sha256").update(`${message}|${screen}`).digest("hex").slice(0, 16)}`;
  return { app, build, screen, message, fatal: b.fatal === true, id };
}

export const appErrorText = (e: AppError): string => `${e.fatal ? "The app closed by itself" : "A screen failed"}${e.screen ? ` on ${e.screen}` : ""} (build ${e.build}): ${e.message}`;
