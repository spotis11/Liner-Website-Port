import { NextRequest, NextResponse } from "next/server";
import {
  createAccount,
  WebsiteAuthError,
  toPublicUser,
} from "@/lib/websiteAuth";
import { issueWebsiteOwnerCookie } from "@/lib/websiteCookie";
import { recoveryTokenFor } from "@/lib/websiteRecovery";
import { scheduleDbMirror } from "@/lib/db";
import { OtpError, startOtpChallenge, emailOtpGateEnabled } from "@/lib/otp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/auth/register — create an account in the website's own database. */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request body." },
        { status: 400 },
      );
    }
    const { account, session } = await createAccount({
      email: String(body.email ?? ""),
      password: String(body.password ?? ""),
      username: String(body.username ?? ""),
      displayName: String(body.displayName ?? ""),
      userAgent: req.headers.get("user-agent"),
    });
    const answerBody = {
      recoveryToken: await recoveryTokenFor(account.id),
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      accessTokenExpiresAt: session.accessTokenExpiresAt,
      user: toPublicUser(account),
    };
    // EMAIL OTP GATE (owner order 2026-12-08, switched off 2026-12-09 until
    // the owner says otherwise): registration is only finished once the
    // emailed 6-digit code is verified. With the gate off the session is
    // handed over directly, exactly like before the gate existed.
    if (!emailOtpGateEnabled()) {
      const response = NextResponse.json(answerBody);
      issueWebsiteOwnerCookie(response, account.id, account.username);
      scheduleDbMirror();
      return response;
    }
    try {
      const challenge = await startOtpChallenge({
        email: account.email ?? "",
        purpose: "register",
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
      console.error("[auth/register] otp gate crashed:", otpError);
      return NextResponse.json(
        {
          error: "Verification is temporarily unavailable. Try again shortly.",
          code: "otp_unavailable",
        },
        { status: 500 },
      );
    }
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
    // unique-constraint races surface as P2002
    if ((error as { code?: string })?.code === "P2002") {
      return NextResponse.json(
        { error: "That email or username is already registered.", code: "TAKEN" },
        { status: 409 },
      );
    }
    console.error("[auth/register]", error);
    return NextResponse.json(
      { error: "Could not create the account. Try again." },
      { status: 500 },
    );
  }
}
