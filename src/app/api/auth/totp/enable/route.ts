import { NextRequest, NextResponse } from "next/server";
import { verifyAccessToken } from "@/lib/websiteAuth";
import { db } from "@/lib/db";
import { verifyTotp } from "@/lib/totp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/auth/totp/enable { code } — confirm the pending secret with a
 * live 6-digit code. From then on sign-in asks for an authenticator code
 * instead of emailing one.
 */
export async function POST(req: NextRequest) {
  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const identity = await verifyAccessToken(bearer);
  if (!identity) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }
  const account = await db.account.findUnique({
    where: { id: identity.accountId },
  });
  if (!account) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }
  if (account.totpEnabledAt) {
    return NextResponse.json(
      { error: "The authenticator is already on.", code: "TOTP_ALREADY_ON" },
      { status: 409 },
    );
  }
  if (!account.totpSecret) {
    return NextResponse.json(
      { error: "Start the setup first.", code: "TOTP_NOT_STARTED" },
      { status: 409 },
    );
  }
  const body = await req.json().catch(() => null);
  const step = verifyTotp(account.totpSecret, String(body?.code ?? ""));
  if (step === null) {
    return NextResponse.json(
      { error: "That code isn't right. Check the app and try again.", code: "TOTP_INVALID" },
      { status: 400 },
    );
  }
  await db.account.update({
    where: { id: account.id },
    data: { totpEnabledAt: new Date(), totpLastStep: step },
  });
  return NextResponse.json({ enabled: true });
}
