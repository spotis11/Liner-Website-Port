import { NextRequest, NextResponse } from "next/server";
import { scheduleDbMirror } from "@/lib/db";
import { resolveTotpIdentity, startTotpSetup, TotpError } from "@/lib/totpFactor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/auth/totp/setup — mint (or rotate) the pending authenticator
 * secret for this sign-in and return the otpauth URI the account tab renders
 * as a QR code. The secret only becomes a factor after /enable verifies a
 * live code from it.
 */
export async function POST(req: NextRequest) {
  const identity = await resolveTotpIdentity(req);
  if (!identity) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }
  try {
    const answer = await startTotpSetup(identity);
    // A pending secret is stable across dialog opens; mirror it so a
    // redeploy between scanning the QR and confirming the code does not
    // invalidate the entry already sitting in the authenticator app.
    scheduleDbMirror();
    return NextResponse.json(answer, {
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    if (error instanceof TotpError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status },
      );
    }
    console.error("[auth/totp/setup]", error);
    return NextResponse.json(
      { error: "Could not start the setup. Try again." },
      { status: 500 },
    );
  }
}
