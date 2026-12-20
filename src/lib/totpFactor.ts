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
  /** Stable email/username keys shared by every device and sign-in method. */
  aliases: string[];
}

/** Normalise an identity key so the same person resolves to one factor. */
export function totpAliases(email?: string | null, username?: string | null): string[] {
  const out: string[] = [];
  const e = String(email ?? "").trim().toLowerCase();
  const u = String(username ?? "").trim().toLowerCase();
  if (e) out.push(`email:${e}`);
  if (u) out.push(`username:${u}`);
  return out;
}

async function enabledFactorSubject(subject: string, includePending = false): Promise<string | null> {
  const factor = await db.totpFactor.findUnique({ where: { subject } });
  if (!factor?.secret) return null;
  if (factor.enabledAt || includePending) return subject;
  return null;
}

/**
 * Find the ONE canonical factor for a person from any device / sign-in method.
 * Direct subjects win; alias rows (email/username) let a factor created on a
 * phone be found when the same person signs in from a laptop via the Liner
 * relay instead of the website account.
 */
export async function findTotpSubject(
  candidates: { subjects?: string[]; aliases?: string[]; includePending?: boolean } = {},
): Promise<string | null> {
  for (const subject of candidates.subjects ?? []) {
    if (!subject) continue;
    const hit = await enabledFactorSubject(subject, candidates.includePending);
    if (hit) {
      // Backfill aliases for factors created before alias rows existed: the
      // first sign-in on the original device binds email/username to the
      // factor so the next device/method finds the same secret.
      const aliases = (candidates.aliases ?? []).filter(Boolean);
      if (aliases.length) await rememberAliases(aliases, hit);
      return hit;
    }
  }
  const aliases = (candidates.aliases ?? []).filter(Boolean);
  if (!aliases.length) return null;
  const row = await db.totpAlias.findFirst({ where: { alias: { in: aliases } } });
  if (!row) return null;
  return enabledFactorSubject(row.subject, candidates.includePending);
}

async function rememberAliases(aliases: string[], subject: string): Promise<void> {
  for (const alias of aliases) {
    try {
      await db.totpAlias.upsert({
        where: { alias },
        create: { alias, subject },
        update: { subject },
      });
    } catch {
      // another device raced us; its binding is as good as ours
    }
  }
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
    const aliases = totpAliases(account?.email, account?.username);
    const own = accountSubject(identity.accountId);
    const shared = await findTotpSubject({ subjects: [own], aliases, includePending: true });
    return {
      subject: shared ?? own,
      label: account?.email ?? account?.username ?? identity.accountId,
      aliases,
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
      | { user?: unknown; username?: unknown; id?: unknown; email?: unknown }
      | null;
    const user = answer?.user ?? answer;
    const own = upstreamSubject(user);
    if (!own) return null;
    const u = user as { username?: unknown; email?: unknown };
    const aliases = totpAliases(
      typeof u.email === "string" ? u.email : undefined,
      typeof u.username === "string" ? u.username : undefined,
    );
    const subject = (await findTotpSubject({ subjects: [own], aliases, includePending: true })) ?? own;
    const label = u.username ?? subject.slice("upstream:".length);
    return { subject, label: String(label), aliases };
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
  // Reuse any factor already bound to this person (possibly created on a
  // different device or through a different sign-in method). One authenticator
  // entry must work everywhere — never mint a second secret per device.
  const shared = await findTotpSubject({
    subjects: [identity.subject],
    aliases: identity.aliases,
    includePending: true,
  });
  const subject = shared ?? identity.subject;
  const factor = await db.totpFactor.findUnique({ where: { subject } });
  if (factor?.enabledAt) {
    throw new TotpError(409, "TOTP_ALREADY_ON", "The authenticator is already on.");
  }
  // Keep a pending secret stable: the QR may already have been scanned into
  // the user's authenticator on another device, and rotating it on every
  // dialog open would silently invalidate that entry there.
  const secret = factor?.secret ?? generateTotpSecret();
  if (!factor) {
    await db.totpFactor.create({ data: { subject, secret } });
  }
  await rememberAliases(identity.aliases, subject);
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
