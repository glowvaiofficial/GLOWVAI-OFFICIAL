import { NextRequest } from "next/server";
import { customerFrom, db, json, limitByIp, limitByUser, limitByUserShared, requirePhoneAccount } from "@/lib/shop/server";
import { ORDER_ID_PATTERN } from "@/lib/shop/orderState";
import { oneOfMine } from "@/lib/refundProgram/store";
import { readUrl, storedFile, uploadTicket } from "@/lib/refundProgram/media";
import { fileClaim, finishUpload, ownPhotos, reportReaction, setReminder, startUpload } from "@/lib/refundProgram/actions";

export const dynamic = "force-dynamic";

// One program of the signed-in customer (the id is its order id). GET shows it: about 5 reads plus one per file.
// POST does one thing, named by `action`: "upload" (a private link for one file, 10 minutes), "uploaded" (the file is
// checked and the day counts), "report" (a reaction), "claim", "reminder", "photos" (links to
// the customer's own before scan and milestone photos, 10 minutes). A program of someone else reads as not found.
// Files go straight to the private storage; they never pass through here.
type Ctx = { params: Promise<{ id: string }> };

async function gate(req: NextRequest, ctx: Ctx, route: string, max: number) {
  const ipLimited = limitByIp(req, route, 240);
  if (ipLimited) return { res: ipLimited };
  const { id } = await ctx.params;
  if (!ORDER_ID_PATTERN.test(id)) return { res: json({ ok: false, error: "This was not found." }, 404) };
  const customer = await customerFrom(req);
  if (!customer) return { res: json({ ok: false, error: "Sign in again to continue." }, 401) };
  const phone = requirePhoneAccount(customer);
  if (phone) return { res: phone };
  const userLimited = limitByUser(customer.uid, route, max);
  if (userLimited) return { res: userLimited };
  return { id, uid: customer.uid };
}

export async function GET(req: NextRequest, ctx: Ctx) {
  const a = await gate(req, ctx, "refund-program-one", 60);
  if (!a.uid) return a.res;
  try {
    const program = await oneOfMine(db(), a.uid, a.id, Date.now());
    return program ? json({ ok: true, program }) : json({ ok: false, error: "This was not found." }, 404);
  } catch {
    return json({ ok: false, error: "We could not load this. Please try again." }, 500);
  }
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const a = await gate(req, ctx, "refund-program-act", 30);
  if (!a.uid) return a.res;
  // Every file costs storage: at most 60 links a day for one customer, counted for all servers together.
  const raw = await req.text();
  if (raw.length > 12_000) return json({ ok: false, error: "That request is too large." }, 413);
  let body: Record<string, unknown>;
  try {
    body = (JSON.parse(raw) ?? {}) as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: "Send the request as JSON." }, 400);
  }
  const store = db();
  const now = Date.now();
  const files = { uploadTicket, storedFile };
  try {
    if (body.action === "upload") {
      const daily = await limitByUserShared(a.uid, "refund-program-upload", 60, 24 * 3_600_000, "Too many uploads today. Please try again tomorrow or open Help.");
      if (daily) return daily;
    }
    const r =
      body.action === "upload" ? await startUpload(store, files, a.uid, a.id, body, now)
      : body.action === "uploaded" ? await finishUpload(store, files, a.uid, a.id, body, now)
      : body.action === "report" ? await reportReaction(store, a.uid, a.id, now)
      : body.action === "claim" ? await fileClaim(store, a.uid, a.id, body, now)
      : body.action === "photos" ? await ownPhotos(store, readUrl, a.uid, a.id, now)
      : body.action === "reminder" ? await setReminder(store, a.uid, a.id, body.minute, now)
      : ({ ok: false, status: 400, code: "BAD_REQUEST", error: "Unknown action." } as const);
    if (!r.ok) return json({ ok: false, code: r.code, error: r.error }, r.status);
    if (body.action === "upload" || body.action === "photos") return json(r);
    return json({ ok: true, program: await oneOfMine(store, a.uid, a.id, now) });
  } catch (err) {
    console.error("[refund-program] action failed", { action: String(body.action).slice(0, 20), code: String((err as { code?: unknown })?.code ?? "unknown") });
    return json({ ok: false, error: "That did not go through. Please try again." }, 500);
  }
}
