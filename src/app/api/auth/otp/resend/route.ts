import { NextRequest, NextResponse } from "next/server";
import { resendOtpCode, OtpError } from "@/lib/otp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/auth/otp/resend — re-email a fresh code for a live challenge.
 * 60-second cooldown between sends (429 + retryAfterSeconds), expiry and the
 * attempt cap carry over. Same answer shape as the challenge start.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const challenge = await resendOtpCode(String(body?.challengeId ?? ""));
    return NextResponse.json({ otpRequired: true, ...challenge });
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
    console.error("[auth/otp/resend]", error);
    return NextResponse.json(
      { error: "Could not resend the code. Try again.", code: "otp_failed" },
      { status: 500 },
    );
  }
}
