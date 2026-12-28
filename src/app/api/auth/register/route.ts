import { NextRequest, NextResponse } from "next/server";
import {
  createAccount,
  WebsiteAuthError,
  toPublicUser,
} from "@/lib/websiteAuth";
import { issueWebsiteOwnerCookie } from "@/lib/websiteCookie";
import { recoveryTokenFor } from "@/lib/websiteRecovery";
import { scheduleDbMirror } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/auth/register — blocked on the web port.
 *
 * Sign-ups happen on tryliner.fun (or the desktop app), never here; the UI
 * shows a notice card with a direct link, and this endpoint refuses account
 * creation outright (client-side-only blocks can be bypassed).
 */
export async function POST(_req: NextRequest) {
  return NextResponse.json(
    {
      error: "You can't create an account here — sign up at https://tryliner.fun",
      code: "SIGNUP_DISABLED",
    },
    { status: 403 },
  );
}

/** Kept for reference: the original desktop-era registration handler. */
export async function disabledCreateAccount(req: NextRequest) {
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
    // Email codes are gone: the authenticator is the only second factor, and
    // it is enforced at sign-in, not at registration.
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
