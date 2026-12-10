import { NextRequest, NextResponse } from "next/server";
import { scheduleDbMirror } from "@/lib/db";
import { disableTotp, resolveTotpIdentity, TotpError } from "@/lib/totpFactor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/auth/totp/disable { code } — turn the authenticator off. A live
 * code is required so a stolen session alone cannot remove the factor.
 */
export async function POST(req: NextRequest) {
  const identity = await resolveTotpIdentity(req);
  if (!identity) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  try {
    await disableTotp(identity.subject, String(body?.code ?? ""));
    // Keep the mirror in sync so the removal survives a redeploy too.
    scheduleDbMirror();
    return NextResponse.json({ enabled: false });
  } catch (error) {
    if (error instanceof TotpError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status },
      );
    }
    console.error("[auth/totp/disable]", error);
    return NextResponse.json(
      { error: "Could not turn the authenticator off. Try again." },
      { status: 500 },
    );
  }
}
