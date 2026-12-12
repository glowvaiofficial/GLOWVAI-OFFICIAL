import { NextRequest, NextResponse } from "next/server";
import { limitByIp } from "@/lib/shop/server";

export const dynamic = "force-dynamic";

// A tiny answer with no database and no sign-in. The store and rider apps call it after a quiet spell so a dead connection is
// dropped at once, and their connection check uses it. Nothing here reads or writes anything. Limited per IP like every route.
export function GET(req: NextRequest) {
  const limited = limitByIp(req, "health", 600);
  if (limited) return limited;
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
