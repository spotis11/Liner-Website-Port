import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { verifyAccessToken } from "@/lib/websiteAuth";
import { openVaultPayload, sealVaultPayload } from "@/lib/otp";
import { generateTotpSecret, totpUri, verifyTotp } from "@/lib/totp";
import { signUpstreamRequest } from "@/lib/upstreamSigner";
import { UPSTREAM_CLIENT_UA } from "@/lib/linerUpstreamService";

/**
 * Google Authenticator factors for BOTH kinds of sign-in this port serves:
 *
 *  - "account:<id>"  - this port's own website accounts (at_/rt_ sessions)
 *  - "upstream:<id>" - a real Liner account signed in through the relay. The
 *    upstream owns that sign-in, so the relay enforces the code itself at
 *    /v1/auth/login, exactly like it enforced the emailed one.
 *
 * One row per subject; the secret is a factor only once enabledAt is set.
 */
export const TOTP_CHALLENGE_TTL_MS = 10 * 60 * 1000;

const UPSTREAM =
  process.env.LINER_UPSTREAM_BASE || "https://api.tryliner.fun";

export class TotpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "TotpError";
  }
}

export function accountSubject(accountId: string): string {
  return `account:${accountId}`;
}

/** Stable subject for an upstream user object ({id?, username?}). */
export function upstreamSubject(user: unknown): string | null {
  if (!user || typeof user !== "object") return null;
  const u = user as { id?: unknown; username?: unknown; sub?: unknown };
  for (const field of [u.id, u.sub, u.username]) {
    if (typeof field === "string" && field.trim()) {
      return `upstream:${field.trim().toLowerCase()}`;
    }
  }
  return null;
}

export interface TotpIdentity {
  subject: string;
  /** Human label for the authenticator entry ("Liner:you@example.com"). */
  label: string;
}

/**
 * Who is this request acting for? A website bearer resolves from our own
 * sessions; any other bearer is a Liner token, proven against the upstream
 * /v1/me before it may touch a factor.
 */
export async function resolveTotpIdentity(
  req: NextRequest,
): Promise<TotpIdentity | null> {
  const bearer =
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!bearer) return null;
  const identity = await verifyAccessToken(bearer);
  if (identity) {
    const account = await db.account.findUnique({
      where: { id: identity.accountId },
      select: { email: true, username: true },
    });
    return {
      subject: accountSubject(identity.accountId),
      label: account?.email ?? account?.username ?? identity.accountId,
    };
  }
  try {
    const res = await fetch(`${UPSTREAM}/v1/me`, {
      headers: {
        authorization: `Bearer ${bearer}`,
        accept: "application/json",
        "user-agent": UPSTREAM_CLIENT_UA,
        // The upstream WAF judges datacenter egress by the client signature,
        // not the UA: an unsigned /v1/me is answered with a challenge page
        // instead of the API (same reason the admin gate signs its probe).
        ...signUpstreamRequest("GET", "/v1/me"),
      },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const answer = (await res.json().catch(() => null)) as
      | { user?: unknown; username?: unknown; id?: unknown }
      | null;
    const user = answer?.user ?? answer;
    const subject = upstreamSubject(user);
    if (!subject) return null;
    const label =
      (user as { username?: unknown })?.username ??
      subject.slice("upstream:".length);
    return { subject, label: String(label) };
  } catch {
    return null;
  }
}

export async function isTotpEnabled(subject: string): Promise<boolean> {
  const factor = await db.totpFactor.findUnique({ where: { subject } });
  return Boolean(factor?.enabledAt && factor.secret);
}

export async function startTotpSetup(
  identity: TotpIdentity,
): Promise<{ secret: string; otpauthUrl: string }> {
  const factor = await db.totpFactor.findUnique({
    where: { subject: identity.subject },
  });
  if (factor?.enabledAt) {
    throw new TotpError(409, "TOTP_ALREADY_ON", "The authenticator is already on.");
  }
  // Keep a pending secret stable: the QR may already have been scanned into
  // the user's authenticator on another device, and rotating it on every
  // dialog open would silently invalidate that entry there.
  const secret = factor?.secret ?? generateTotpSecret();
  if (!factor) {
    await db.totpFactor.create({
      data: { subject: identity.subject, secret },
    });
  }
  return { secret, otpauthUrl: totpUri(secret, identity.label) };
}

export async function enableTotp(
  subject: string,
  code: string,
): Promise<void> {
  const factor = await db.totpFactor.findUnique({ where: { subject } });
  if (!factor) {
    throw new TotpError(409, "TOTP_NOT_STARTED", "Start the setup first.");
  }
  if (factor.enabledAt) {
    throw new TotpError(409, "TOTP_ALREADY_ON", "The authenticator is already on.");
  }
  const step = verifyTotp(factor.secret, code);
  if (step === null) {
    throw new TotpError(
      400,
      "TOTP_INVALID",
      "That code isn't right. Check the app and try again.",
    );
  }
  await db.totpFactor.update({
    where: { subject },
    data: { enabledAt: new Date(), lastStep: step },
  });
}

export async function disableTotp(
  subject: string,
  code: string,
): Promise<void> {
  const factor = await db.totpFactor.findUnique({ where: { subject } });
  if (!factor?.enabledAt) return;
  const step = verifyTotp(factor.secret, code);
  if (step === null) {
    throw new TotpError(
      400,
      "TOTP_INVALID",
      "That code isn't right. Check the app and try again.",
    );
  }
  await db.totpFactor.delete({ where: { subject } });
}

/** Verify + consume one code (replay-protected by lastStep). */
export async function checkTotpCode(
  subject: string,
  code: string,
): Promise<boolean> {
  const factor = await db.totpFactor.findUnique({ where: { subject } });
  if (!factor?.enabledAt) return false;
  const step = verifyTotp(factor.secret, code);
  if (step === null) return false;
  if (factor.lastStep !== null && step <= factor.lastStep) return false;
  await db.totpFactor.update({
    where: { subject },
    data: { lastStep: step },
  });
  return true;
}

/** Vault a session behind an authenticator challenge (single use). */
export async function sealTotpChallenge(
  subject: string,
  payload: string,
): Promise<{ challengeId: string; expiresAt: string }> {
  const expiresAt = new Date(Date.now() + TOTP_CHALLENGE_TTL_MS);
  const challengeId = await sealVaultPayload(
    JSON.stringify({ subject, payload, exp: expiresAt.getTime() }),
  );
  return { challengeId, expiresAt: expiresAt.toISOString() };
}

export async function openTotpChallenge(
  challengeId: string,
): Promise<{ subject: string; payload: string } | null> {
  if (!challengeId) return null;
  const opened = await openVaultPayload(challengeId);
  if (!opened) return null;
  try {
    const state = JSON.parse(opened) as {
      subject?: unknown;
      payload?: unknown;
      exp?: unknown;
    };
    if (
      typeof state.subject !== "string" ||
      typeof state.payload !== "string" ||
      typeof state.exp !== "number" ||
      Date.now() > state.exp
    ) {
      return null;
    }
    return { subject: state.subject, payload: state.payload };
  } catch {
    return null;
  }
}
