import { NextRequest, NextResponse } from "next/server";
import { verifyOtpCode, OtpError } from "@/lib/otp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/auth/otp/verify — exchange the emailed 6-digit code for the
 * vaulted sign-in/registration session. The answer body is EXACTLY the
 * original login/register response (upstream tokens + user, or the website
 * session shape), so the client feeds it into its normal save-login path.
 * Single use; 5 wrong entries kill the challenge; 10-minute TTL.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const { payload } = await verifyOtpCode(
      String(body?.challengeId ?? ""),
      String(body?.code ?? ""),
    );
    return new NextResponse(payload, {
      status: 200,
      headers: { "content-type": "application/json" },
    });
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
    console.error("[auth/otp/verify]", error);
    return NextResponse.json(
      { error: "Verification failed. Try again.", code: "otp_failed" },
      { status: 500 },
    );
  }
}
