import { NextRequest, NextResponse } from "next/server";
import { isTotpEnabled, resolveTotpIdentity } from "@/lib/totpFactor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/auth/totp — the sign-in's authenticator state. Works for both a
 * website bearer and a Liner upstream bearer (resolved against /v1/me).
 */
export async function GET(req: NextRequest) {
  const identity = await resolveTotpIdentity(req);
  if (!identity) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }
  return NextResponse.json(
    { enabled: await isTotpEnabled(identity.subject) },
    { headers: { "cache-control": "no-store" } },
  );
}
