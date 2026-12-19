import { NextRequest } from "next/server";
import { parseEntry } from "@/lib/shop/scanHistory";
import { deleteAll, listEntries, saveEntry } from "@/lib/shop/scanHistoryStore";
import { customerFrom, json, limitByIp, limitByUser, requirePhoneAccount } from "@/lib/shop/server";

export const dynamic = "force-dynamic";

// The person's own skin scan history, only when they switched it on in the app. Numbers only, no photo. Own data only.
async function who(req: NextRequest, route: string, userMax: number) {
  const ipLimited = limitByIp(req, route, 120);
  if (ipLimited) return { res: ipLimited };
  const customer = await customerFrom(req);
  if (!customer) return { res: json({ ok: false, error: "Sign in again to continue." }, 401) };
  const gate = requirePhoneAccount(customer);
  if (gate) return { res: gate };
  const userLimited = limitByUser(customer.uid, route, userMax);
  if (userLimited) return { res: userLimited };
  return { uid: customer.uid };
}

export async function GET(req: NextRequest) {
  const a = await who(req, "scan-history-get", 30);
  if (!a.uid) return a.res;
  try {
    return json({ ok: true, entries: await listEntries(a.uid) });
  } catch {
    return json({ ok: false, error: "We could not load your scan history. Please try again." }, 500);
  }
}

export async function POST(req: NextRequest) {
  const a = await who(req, "scan-history-save", 20);
  if (!a.uid) return a.res;
  const raw = await req.text();
  if (raw.length > 4000) return json({ ok: false, error: "That request is too large." }, 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ ok: false, error: "Send the scan as JSON." }, 400);
  }
  const entry = parseEntry(body);
  if (!entry) return json({ ok: false, error: "That scan could not be saved." }, 400);
  try {
    await saveEntry(a.uid, entry);
    return json({ ok: true });
  } catch {
    return json({ ok: false, error: "We could not save your scan. Please try again." }, 500);
  }
}

export async function DELETE(req: NextRequest) {
  const a = await who(req, "scan-history-delete", 5);
  if (!a.uid) return a.res;
  try {
    return json({ ok: true, deleted: await deleteAll(a.uid) });
  } catch {
    return json({ ok: false, error: "We could not delete your scan history. Please try again." }, 500);
  }
}
