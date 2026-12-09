import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { openVaultPayload } from "@/lib/otp";
import { verifyTotp } from "@/lib/totp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The sign-in gate is the only TOTP surface reachable without a session, so
// it carries its own attempt guard: a wrong-code loop on one box must not be
// able to walk the 6-digit space while a challenge is live.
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
 * a password sign-in. The challenge is the sealed session /api/auth/login
 * vaulted when the password was correct; a valid code releases it exactly as
 * the emailed code would.
 */
export async function POST(req: NextRequest) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local";
  if (rateLimited(ip)) {
    return NextResponse.json(
      { error: "Too many attempts. Try again in a few minutes.", code: "TOTP_RATE_LIMITED" },
      { status: 429 },
    );
  }

  const body = await req.json().catch(() => null);
  const challengeId = String(body?.challengeId ?? "");
  const code = String(body?.code ?? "");
  const opened = challengeId ? await openVaultPayload(challengeId) : null;
  if (!opened) {
    return NextResponse.json(
      { error: "This verification request is invalid. Sign in again.", code: "TOTP_CHALLENGE_INVALID" },
      { status: 400 },
    );
  }
  let state: { accountId?: string; payload?: string; exp?: number };
  try {
    state = JSON.parse(opened) as typeof state;
  } catch {
    return NextResponse.json(
      { error: "This verification request is invalid. Sign in again.", code: "TOTP_CHALLENGE_INVALID" },
      { status: 400 },
    );
  }
  if (
    !state.accountId ||
    !state.payload ||
    typeof state.exp !== "number" ||
    Date.now() > state.exp
  ) {
    return NextResponse.json(
      { error: "This request expired. Sign in again.", code: "TOTP_EXPIRED" },
      { status: 410 },
    );
  }

  const account = await db.account.findUnique({
    where: { id: state.accountId },
  });
  if (!account?.totpSecret || !account.totpEnabledAt) {
    return NextResponse.json(
      { error: "The authenticator is not set up for this account.", code: "TOTP_NOT_ENABLED" },
      { status: 400 },
    );
  }
  const step = verifyTotp(account.totpSecret, code);
  if (step === null) {
    return NextResponse.json(
      { error: "That code isn't right. Check the app and try again.", code: "TOTP_INVALID" },
      { status: 401 },
    );
  }
  if (account.totpLastStep !== null && step <= account.totpLastStep) {
    return NextResponse.json(
      { error: "That code was already used. Wait for the next one.", code: "TOTP_REUSED" },
      { status: 401 },
    );
  }
  await db.account.update({
    where: { id: account.id },
    data: { totpLastStep: step },
  });
  return new NextResponse(state.payload, {
    status: 200,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}
