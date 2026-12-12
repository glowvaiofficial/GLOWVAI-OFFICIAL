import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// A tiny answer with no database and no sign-in. The store and rider apps call it after a quiet spell so a dead connection is
// dropped at once, and their connection check uses it. Nothing here reads or writes anything.
export function GET() {
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
