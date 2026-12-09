import { NextRequest, NextResponse } from "next/server";
import { verifyAccessToken } from "@/lib/websiteAuth";
import { db } from "@/lib/db";
import { verifyTotp } from "@/lib/totp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/auth/totp/disable { code } — turn the authenticator off. A live
 * code is required so a stolen session alone cannot remove the factor.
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
  if (!account.totpEnabledAt || !account.totpSecret) {
    return NextResponse.json({ enabled: false });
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
    data: { totpSecret: null, totpEnabledAt: null, totpLastStep: null },
  });
  return NextResponse.json({ enabled: false });
}
