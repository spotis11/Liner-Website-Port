import { NextRequest, NextResponse } from "next/server";
import {
  authenticate,
  WebsiteAuthError,
  toPublicUser,
} from "@/lib/websiteAuth";
import { issueWebsiteOwnerCookie } from "@/lib/websiteCookie";
import { recoveryTokenFor } from "@/lib/websiteRecovery";
import { scheduleDbMirror } from "@/lib/db";
import { maskEmail } from "@/lib/otp";
import {
  accountSubject,
  isTotpEnabled,
  sealTotpChallenge,
} from "@/lib/totpFactor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/auth/login — email or username + password, against our own db. */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const { account, session } = await authenticate(
      String(body?.email ?? ""),
      String(body?.password ?? ""),
      req.headers.get("user-agent"),
    );
    const answerBody = {
      recoveryToken: await recoveryTokenFor(account.id),
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      accessTokenExpiresAt: session.accessTokenExpiresAt,
      user: toPublicUser(account),
    };
    // AUTHENTICATOR GATE: when the account carries a confirmed TOTP factor,
    // the code from the authenticator app is the second factor. The session is
    // vaulted in the sealed challenge and /api/auth/totp/verify releases it.
    if (await isTotpEnabled(accountSubject(account.id))) {
      const { challengeId, expiresAt } = await sealTotpChallenge(
        accountSubject(account.id),
        JSON.stringify(answerBody),
      );
      return NextResponse.json({
        otpRequired: true,
        method: "totp",
        purpose: "login",
        challengeId,
        maskedEmail: account.email ? maskEmail(account.email) : "authenticator",
        expiresAt,
        resendAvailableAt: expiresAt,
      });
    }
    const response = NextResponse.json(answerBody);
    issueWebsiteOwnerCookie(response, account.id, account.username);
    scheduleDbMirror();
    return response;
  } catch (error) {
    if (error instanceof WebsiteAuthError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status },
      );
    }
    console.error("[auth/login]", error);
    return NextResponse.json(
      { error: "Sign in failed. Try again." },
      { status: 500 },
    );
  }
}
