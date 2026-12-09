import { NextRequest, NextResponse } from "next/server";
import {
  authenticate,
  WebsiteAuthError,
  toPublicUser,
} from "@/lib/websiteAuth";
import { issueWebsiteOwnerCookie } from "@/lib/websiteCookie";
import { recoveryTokenFor } from "@/lib/websiteRecovery";
import { scheduleDbMirror } from "@/lib/db";
import { OtpError, startOtpChallenge, sealVaultPayload, maskEmail, OTP_TTL_MS, emailOtpGateEnabled } from "@/lib/otp";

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
    // AUTHENTICATOR GATE: when the account carries a confirmed TOTP secret,
    // the code from the authenticator app replaces the emailed one. The
    // session is vaulted in the sealed challenge exactly like the email gate
    // below, and /api/auth/totp/verify releases it.
    if (account.totpEnabledAt && account.totpSecret) {
      const expiresAt = new Date(Date.now() + OTP_TTL_MS);
      const challengeId = await sealVaultPayload(
        JSON.stringify({
          accountId: account.id,
          payload: answerBody,
          exp: expiresAt.getTime(),
        }),
      );
      return NextResponse.json({
        otpRequired: true,
        method: "totp",
        purpose: "login",
        challengeId,
        maskedEmail: account.email ? maskEmail(account.email) : "authenticator",
        expiresAt: expiresAt.toISOString(),
        resendAvailableAt: expiresAt.toISOString(),
      });
    }
    // EMAIL OTP GATE (owner order 2026-12-08, switched off 2026-12-09 until
    // the owner says otherwise): a correct password no longer mints the
    // client-visible session directly — the answer is vaulted and a 6-digit
    // code is emailed; only /api/auth/otp/verify releases it.
    if (account.email && emailOtpGateEnabled()) {
      try {
        const challenge = await startOtpChallenge({
          email: account.email,
          purpose: "login",
          kind: "website",
          payload: JSON.stringify(answerBody),
          ip:
            req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
            req.headers.get("x-real-ip") ||
            null,
          userAgent: req.headers.get("user-agent"),
        });
        return NextResponse.json({ otpRequired: true, ...challenge });
      } catch (otpError) {
        if (otpError instanceof OtpError) throw otpError;
        console.error("[auth/login] otp gate crashed:", otpError);
        return NextResponse.json(
          {
            error: "Verification is temporarily unavailable. Try again shortly.",
            code: "otp_unavailable",
          },
          { status: 500 },
        );
      }
    }
    // no inbox on file (legacy Discord-linked account with an added password)
    // — the gate cannot send a code there, keep the historical ungated answer
    const response = NextResponse.json(answerBody);
    issueWebsiteOwnerCookie(response, account.id, account.username);
    scheduleDbMirror();
    return response;
  } catch (error) {
    if (error instanceof OtpError) {
      return NextResponse.json(
        {
        error: error.message,
        message: error.message,
        code: error.code,
        ...(error.extra ? { details: error.extra, ...error.extra } : {}),
      },
        { status: error.status },
      );
    }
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
