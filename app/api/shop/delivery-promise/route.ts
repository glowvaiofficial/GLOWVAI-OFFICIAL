import { NextRequest } from "next/server";
import { json, limitByIp } from "@/lib/shop/server";
import { publicPromise } from "@/lib/promise/store";

export const dynamic = "force-dynamic";

// How soon an order to this pincode can really arrive, right now: a store that is on and a free rider mean 30 minutes, else
// later today or the next morning (lib/promise/rules.ts). Public: no store or rider is named or counted. promise is null when no
// store covers the pincode or the answer is not known; the app then says nothing about time. Limit: 60 a minute per IP address.
export async function GET(req: NextRequest) {
  const limited = limitByIp(req, "delivery-promise-get", 60);
  if (limited) return limited;
  const pincode = (req.nextUrl.searchParams.get("pincode") ?? "").trim();
  if (!/^\d{6}$/.test(pincode)) return json({ ok: false, error: "Enter a 6-digit pincode." }, 400);
  try {
    return json({ ok: true, promise: await publicPromise(pincode) });
  } catch (err) {
    console.error("[promise] not read", (err as { code?: string })?.code ?? "UNKNOWN");
    return json({ ok: true, promise: null });
  }
}
