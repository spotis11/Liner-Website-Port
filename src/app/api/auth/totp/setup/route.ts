import { NextRequest, NextResponse } from "next/server";
import { verifyAccessToken } from "@/lib/websiteAuth";
import { db } from "@/lib/db";
import { generateTotpSecret, totpUri } from "@/lib/totp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/auth/totp/setup — mint (or rotate) the pending authenticator
 * secret for the signed-in account and return the otpauth URI the account tab
 * renders as a QR code. The secret only becomes a sign-in factor after a code
 * from it is verified by /api/auth/totp/enable.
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
  const secret = generateTotpSecret();
  await db.account.update({
    where: { id: account.id },
    data: { totpSecret: secret },
  });
  return NextResponse.json(
    { secret, otpauthUrl: totpUri(secret, account.email ?? account.username) },
    { headers: { "cache-control": "no-store" } },
  );
}
