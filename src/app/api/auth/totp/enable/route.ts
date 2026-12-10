import { NextRequest, NextResponse } from "next/server";
import { scheduleDbMirror } from "@/lib/db";
import { enableTotp, resolveTotpIdentity, TotpError } from "@/lib/totpFactor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/auth/totp/enable { code } — confirm the pending secret with a
 * live 6-digit code. From then on sign-in asks for an authenticator code.
 */
export async function POST(req: NextRequest) {
  const identity = await resolveTotpIdentity(req);
  if (!identity) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  try {
    await enableTotp(identity.subject, String(body?.code ?? ""));
    // Persist the factor in the runtime mirror right away: a redeploy that
    // recreates the container must not turn 2FA off.
    scheduleDbMirror();
    return NextResponse.json({ enabled: true });
  } catch (error) {
    if (error instanceof TotpError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status },
      );
    }
    console.error("[auth/totp/enable]", error);
    return NextResponse.json(
      { error: "Could not turn the authenticator on. Try again." },
      { status: 500 },
    );
  }
}
