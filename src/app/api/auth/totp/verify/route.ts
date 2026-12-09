import { NextRequest, NextResponse } from "next/server";
import { checkTotpCode, openTotpChallenge } from "@/lib/totpFactor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The sign-in gate is reachable without a session, so it carries its own
// attempt guard: a wrong-code loop on one box must not walk the 6-digit
// space while a challenge is live.
const RATE_MAX = 10;
const RATE_WINDOW_MS = 5 * 60 * 1000;
const rateHits = new Map<string, number[]>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const hits = (rateHits.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  hits.push(now);
  rateHits.set(ip, hits);
  if (rateHits.size > 5000) rateHits.clear();
  return hits.length > RATE_MAX;
}

/**
 * POST /api/auth/totp/verify { challengeId, code } — the authenticator step of
 * a sign-in. The challenge is the sealed session the login route vaulted when
 * the password was correct; a valid code releases it exactly as the emailed
 * code did. Single use: the factor's lastStep rejects a repeated code.
 */
export async function POST(req: NextRequest) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local";
  if (rateLimited(ip)) {
    return NextResponse.json(
      {
        error: "Too many attempts. Try again in a few minutes.",
        code: "TOTP_RATE_LIMITED",
      },
      { status: 429 },
    );
  }

  const body = await req.json().catch(() => null);
  const challenge = await openTotpChallenge(String(body?.challengeId ?? ""));
  if (!challenge) {
    return NextResponse.json(
      {
        error: "This request expired or is invalid. Sign in again.",
        code: "TOTP_CHALLENGE_INVALID",
      },
      { status: 400 },
    );
  }
  const ok = await checkTotpCode(challenge.subject, String(body?.code ?? ""));
  if (!ok) {
    return NextResponse.json(
      {
        error: "That code isn't right. Check the app and try again.",
        code: "TOTP_INVALID",
      },
      { status: 401 },
    );
  }
  return new NextResponse(challenge.payload, {
    status: 200,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}
