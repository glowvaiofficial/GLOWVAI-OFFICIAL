import { NextResponse, type NextRequest } from "next/server";
import { vendorIdentity } from "@/lib/vendor/auth";
import { limitByUserShared } from "@/lib/shop/server";
import { pickupCodeForStore } from "@/lib/rider/pickupCode";
import { RiderError } from "@/lib/rider/errors";
import { checkOrderId } from "@/lib/rider/deliveries";
import { riderSecret } from "@/lib/rider/session";

export const dynamic = "force-dynamic";

// The STORE reads this to show the pickup code at handover (the vendor portal order screen calls it with the vendor's
// Firebase ID token). Only the store that owns the order, only while it is ready for pickup. no-store.
export async function GET(req: NextRequest, context: { params: Promise<{ orderId: string }> }) {
  const headers = { "Cache-Control": "no-store" };
  try {
    riderSecret();
    const vendor = await vendorIdentity(req.headers.get("authorization"));
    const limited = await limitByUserShared(vendor.uid, "handover-pickup-code", 60, 60_000);
    if (limited) return limited;
    const orderId = checkOrderId((await context.params).orderId);
    return NextResponse.json({ ok: true, ...(await pickupCodeForStore(vendor.uid, orderId)) }, { headers });
  } catch (err) {
    if (err instanceof RiderError) return NextResponse.json({ ok: false, error: err.message, code: err.code }, { status: err.status, headers });
    const status = (err as { status?: number })?.status;
    if (status === 401 || status === 403) return NextResponse.json({ ok: false, error: "Sign in as the store to see the pickup code.", code: "UNAUTHENTICATED" }, { status, headers });
    console.error("[handover] pickup-code failed", (err as Error | undefined)?.name ?? "error");
    return NextResponse.json({ ok: false, error: "Something went wrong. Please try again.", code: "INTERNAL" }, { status: 500, headers });
  }
}
