import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { db, ensureDbReady } from "@/lib/db";
import { sendOtpEmail } from "@/lib/mailer";

/**
 * Email one-time-code gate for Liner sign-in / registration (the owner's
 * 2026-12-08 order: "stops user from logging in until they receive the code
 * from their emails").
 *
 * SHAPE — a challenge row per (email, purpose), holding:
 *  - a 6-digit code, stored ONLY as a sha256 hash (a db leak never leaks a
 *    live code), single-use, 10-minute TTL ("It works once, for 10 minutes")
 *  - the vaulted session payload (the upstream/website login answer the user
 *    would have received) AES-256-GCM encrypted at rest with a key that lives
 *    in SystemKey — the login answer must not sit in plaintext next to the
 *    code hash guarding it
 *  - attempt counter (max 5 wrong entries kills the challenge — restart the
 *    sign-in) and a 60 s resend cooldown (mail-bomb guard)
 *
 * DELIVERY POLICY — hard gate: if the code mail cannot be sent (SMTP not
 * configured / provider auth failure / network), the sign-in stays blocked
 * with CODE_SEND_FAILED. That is the requested behaviour; the failure is
 * loud in the server log so a broken transport is noticed instead of
 * silently locking everyone out.
 *
 * DEV ONLY — OTP_DEV_ECHO=1 echoes the code in the API answer so the local
 * e2e scripts (no Gmail app password in the sandbox) can complete the flow.
 * The running.sh deploy whitelist never ships that variable, and production
 * behavior is unchanged: the code travels by email only.
 */

export const OTP_TTL_MS = 10 * 60 * 1000; // "It works once, for 10 minutes."
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
/** Per-IP hourly cap on NEW challenges — stops one box mail-bombing Gmail. */
export const OTP_IP_HOURLY_CAP = 24;

/**
 * Owner switch for the emailed-code gate. Off unless EMAIL_OTP_GATE=1 is set
 * on the deployment: the owner asked for the gate to be removed for now
 * (2026-12-09, "ill tell u when to add it back") after the SMTP identity
 * stopped authenticating. Flip the variable to bring it back, no code change.
 */
export function emailOtpGateEnabled(): boolean {
  return process.env.EMAIL_OTP_GATE === "1";
}

export type OtpPurpose = "login" | "register";
/** website = /api/auth/* session vault; upstream = /v1 relay session vault. */
export type OtpKind = "website" | "upstream";

export class OtpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly extra?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "OtpError";
  }
}

/** Map an OtpError onto the { error, code } JSON shape the SPA understands. */
export function otpErrorToResponse(error: OtpError): NextResponse {
  // `error` is the historical website-port convention; `message`/`details`
  // are what the SPA's errorFromResponse parser actually lifts.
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

// ---- vault (AES-256-GCM) ----------------------------------------------------

let cachedKey: Buffer | null = null;

async function vaultKey(): Promise<Buffer> {
  if (cachedKey) return cachedKey;
  await ensureDbReady();
  const envKey = process.env.OTP_VAULT_SECRET || process.env.ADMIN_GATE_SECRET;
  if (envKey && envKey.trim().length >= 8) {
    cachedKey = crypto.createHash("sha256").update(envKey.trim()).digest();
    return cachedKey;
  }
  // No env secret (fresh sandbox/dev): mint one and persist it — same pattern
  // as the rest of SystemKey state, stable across restarts.
  const row = await db.systemKey.findUnique({ where: { key: "otp_vault_key" } });
  if (row) {
    cachedKey = Buffer.from(row.value, "hex");
    return cachedKey;
  }
  const fresh = crypto.randomBytes(32);
  try {
    await db.systemKey.create({
      data: { key: "otp_vault_key", value: fresh.toString("hex") },
    });
  } catch {
    // raced another boot — the winner's key is the authority
    const winner = await db.systemKey.findUnique({
      where: { key: "otp_vault_key" },
    });
    if (winner) {
      cachedKey = Buffer.from(winner.value, "hex");
      return cachedKey;
    }
  }
  cachedKey = fresh;
  return cachedKey;
}

function sealPayload(plaintext: string, key: Buffer): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return [
    iv.toString("hex"),
    cipher.getAuthTag().toString("hex"),
    enc.toString("base64"),
  ].join(".");
}

function openPayload(sealed: string, key: Buffer): string | null {
  try {
    const [ivHex, tagHex, dataB64] = sealed.split(".");
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(ivHex, "hex"),
    );
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    return Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}

/**
 * Seal/open an arbitrary payload with the same vault key the OTP challenges
 * use. The TOTP sign-in gate keeps its short-lived state (account id, expiry,
 * vaulted session) in one sealed token instead of a database row.
 */
export async function sealVaultPayload(plaintext: string): Promise<string> {
  return sealPayload(plaintext, await vaultKey());
}

export async function openVaultPayload(sealed: string): Promise<string | null> {
  return openPayload(sealed, await vaultKey());
}

// ---- code hashing -----------------------------------------------------------

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function mintCode(): string {
  // 6 digits, unbiased (rejection sampling), sent to the user's inbox
  const max = 1_000_000;
  const range = 0x100000000 % max;
  let n: number;
  do {
    n = crypto.randomBytes(4).readUInt32BE(0);
  } while (n >= 0x100000000 - range);
  return String(n % max).padStart(6, "0");
}

/** GitHub-style masked address: w**********8@gmail.com */
export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!domain) return "***";
  if (local.length <= 2) return `${local[0] ?? "*"}***@${domain}`;
  const keep = local.length <= 3 ? 2 : 1;
  const stars = "*".repeat(Math.max(local.length - keep - 1, 3));
  return `${local.slice(0, keep)}${stars}${local.slice(-1)}@${domain}`;
}

// ---- challenge lifecycle ----------------------------------------------------

export interface OtpChallenge {
  challengeId: string;
  purpose: OtpPurpose;
  maskedEmail: string;
  expiresAt: string;
  resendAvailableAt: string;
  /** Dev only (OTP_DEV_ECHO=1, sandbox e2e) — never set in production. */
  devCode?: string;
}

interface StartInput {
  email: string;
  purpose: OtpPurpose;
  kind: OtpKind;
  /** JSON string of the session payload the user gets once verified. */
  payload: string;
  ip: string | null;
  userAgent: string | null;
}

function activeFilter() {
  return { expiresAt: { gt: new Date() }, consumedAt: null };
}

export async function startOtpChallenge(input: StartInput): Promise<OtpChallenge> {
  await ensureDbReady();
  const email = input.email.trim().toLowerCase();
  if (!email || !email.includes("@") || email.length > 320) {
    throw new OtpError(400, "OTP_INVALID_EMAIL", "A valid email is required.");
  }
  const now = Date.now();

  // per-IP flood guard on brand-new challenges
  if (input.ip) {
    const recent = await db.emailOtp.count({
      where: { ip: input.ip, createdAt: { gt: new Date(now - 60 * 60 * 1000) } },
    });
    if (recent >= OTP_IP_HOURLY_CAP) {
      throw new OtpError(
        429,
        "OTP_RATE_LIMITED",
        "Too many code requests. Try again later.",
        { retryAfterSeconds: 3600 },
      );
    }
  }

  const key = await vaultKey();

  // Reuse the live challenge when one is still fresh: a user re-submitting
  // the login form must not silently mint a fresh code every keystroke.
  const existing = await db.emailOtp.findFirst({
    where: { email, purpose: input.purpose, ...activeFilter() },
    orderBy: { createdAt: "desc" },
  });

  let row = existing;
  let resent = false;
  let echoedCode: string | null = null;
  if (existing && now - existing.lastSentAt.getTime() < OTP_RESEND_COOLDOWN_MS) {
    // inside the cooldown — keep the same code/mail, just re-answer
    row = existing;
  } else {
    const code = mintCode();
    echoedCode = code;
    const data = {
      codeHash: sha256(`${email}:${code}`),
      attempts: 0,
      payload: sealPayload(input.payload, key),
      kind: input.kind,
      expiresAt: new Date(now + OTP_TTL_MS),
      lastSentAt: new Date(now),
    };
    if (existing) {
      row = await db.emailOtp.update({ where: { id: existing.id }, data });
      resent = true;
    } else {
      row = await db.emailOtp.create({
        data: { email, purpose: input.purpose, ip: input.ip, ...data },
      });
    }
    const render = await sendOtpEmail({
      email,
      code,
      purpose: input.purpose,
      minutes: Math.round(OTP_TTL_MS / 60000),
    });
    if (!render.ok && process.env.OTP_DEV_ECHO !== "1") {
      // HARD GATE — no code delivered, no way past the sign-in. Loud log so
      // the transport problem is diagnosable from the deploy logs. (The dev
      // echo below is sandbox-only: OTP_DEV_ECHO is never shipped to prod.)
      console.error(
        `[otp] CODE_SEND_FAILED for ${maskEmail(email)} (${input.purpose}): ${render.error}`,
      );
      await db.emailOtp.delete({ where: { id: row.id } }).catch(() => undefined);
      throw new OtpError(
        503,
        "CODE_SEND_FAILED",
        "We couldn't email your verification code. Please try again in a few minutes.",
      );
    }
    if (!render.ok) {
      console.warn(
        `[otp] DEV ECHO delivery for ${maskEmail(email)}: smtp unavailable (${render.error}) — code rides in the API answer`,
      );
    } else {
      console.log(
        `[otp] ${resent ? "resent" : "sent"} code for ${maskEmail(email)} (${input.purpose}) via ${render.provider}`,
      );
    }
  }

  return {
    challengeId: row.id,
    purpose: input.purpose,
    maskedEmail: maskEmail(email),
    expiresAt: row.expiresAt.toISOString(),
    resendAvailableAt: new Date(
      row.lastSentAt.getTime() + OTP_RESEND_COOLDOWN_MS,
    ).toISOString(),
    ...(process.env.OTP_DEV_ECHO === "1" && echoedCode
      ? { devCode: echoedCode }
      : {}),
  };
}

export interface VerifyOutcome {
  /** The vaulted session payload — return it to the client as-is. */
  payload: string;
  challenge: OtpChallengePublic;
}

interface OtpChallengePublic {
  email: string;
  purpose: OtpPurpose;
}

export async function verifyOtpCode(
  challengeId: string,
  code: string,
): Promise<VerifyOutcome> {
  await ensureDbReady();
  const clean = (code ?? "").replace(/\D/g, "");
  if (!challengeId || clean.length !== 6) {
    throw new OtpError(400, "OTP_INVALID", "Enter the 6-digit code.");
  }
  const row = await db.emailOtp.findUnique({ where: { id: challengeId } });
  if (!row || row.consumedAt) {
    throw new OtpError(404, "OTP_NOT_FOUND", "This verification request no longer exists. Sign in again.");
  }
  if (row.expiresAt.getTime() <= Date.now()) {
    throw new OtpError(
      410,
      "OTP_EXPIRED",
      "This code has expired. Sign in again to get a fresh one.",
    );
  }
  if (row.attempts >= OTP_MAX_ATTEMPTS) {
    await db.emailOtp
      .update({ where: { id: row.id }, data: { consumedAt: new Date() } })
      .catch(() => undefined);
    throw new OtpError(
      429,
      "OTP_TOO_MANY_ATTEMPTS",
      "Too many wrong codes. Sign in again to start over.",
    );
  }
  const ok = crypto.timingSafeEqual(
    Buffer.from(sha256(`${row.email}:${clean}`), "hex"),
    Buffer.from(row.codeHash, "hex"),
  );
  if (!ok) {
    const attempts = row.attempts + 1;
    await db.emailOtp
      .update({ where: { id: row.id }, data: { attempts } })
      .catch(() => undefined);
    const left = Math.max(OTP_MAX_ATTEMPTS - attempts, 0);
    if (left === 0) {
      await db.emailOtp
        .update({ where: { id: row.id }, data: { consumedAt: new Date() } })
        .catch(() => undefined);
      throw new OtpError(
        429,
        "OTP_TOO_MANY_ATTEMPTS",
        "Too many wrong codes. Sign in again to start over.",
      );
    }
    throw new OtpError(400, "OTP_INVALID", "That code isn't right.", {
      attemptsLeft: left,
    });
  }
  const key = await vaultKey();
  const payload = openPayload(row.payload, key);
  if (payload === null) {
    // vault sealed with a different key (env secret rotated) — start over
    throw new OtpError(
      410,
      "OTP_EXPIRED",
      "This verification request is no longer valid. Sign in again.",
    );
  }
  await db.emailOtp
    .update({ where: { id: row.id }, data: { consumedAt: new Date() } })
    .catch(() => undefined);
  // best-effort: drop any other pending challenge for the same inbox
  await db.emailOtp
    .deleteMany({ where: { email: row.email, consumedAt: null, id: { not: row.id } } })
    .catch(() => undefined);
  return { payload, challenge: { email: row.email, purpose: row.purpose as OtpPurpose } };
}

export async function resendOtpCode(challengeId: string): Promise<OtpChallenge> {
  await ensureDbReady();
  const row = await db.emailOtp.findUnique({ where: { id: challengeId } });
  if (!row || row.consumedAt) {
    throw new OtpError(404, "OTP_NOT_FOUND", "This verification request no longer exists. Sign in again.");
  }
  const now = Date.now();
  const sinceLast = now - row.lastSentAt.getTime();
  if (sinceLast < OTP_RESEND_COOLDOWN_MS) {
    throw new OtpError(
      429,
      "OTP_COOLDOWN",
      "Wait a moment before requesting another code.",
      {
        retryAfterSeconds: Math.ceil((OTP_RESEND_COOLDOWN_MS - sinceLast) / 1000),
      },
    );
  }
  if (row.expiresAt.getTime() <= now) {
    throw new OtpError(
      410,
      "OTP_EXPIRED",
      "This verification request expired. Sign in again to get a fresh code.",
    );
  }
  if (row.attempts >= OTP_MAX_ATTEMPTS) {
    throw new OtpError(
      429,
      "OTP_TOO_MANY_ATTEMPTS",
      "Too many wrong codes. Sign in again to start over.",
    );
  }
  const code = mintCode();
  const key = await vaultKey();
  // re-seal from the existing payload so a resend never widens the vault
  const plaintext = openPayload(row.payload, key);
  if (plaintext === null) {
    throw new OtpError(
      410,
      "OTP_EXPIRED",
      "This verification request is no longer valid. Sign in again.",
    );
  }
  const updated = await db.emailOtp.update({
    where: { id: row.id },
    data: {
      codeHash: sha256(`${row.email}:${code}`),
      attempts: 0,
      payload: sealPayload(plaintext, key),
      expiresAt: new Date(now + OTP_TTL_MS),
      lastSentAt: new Date(now),
    },
  });
  const render = await sendOtpEmail({
    email: row.email,
    code,
    purpose: row.purpose as OtpPurpose,
    minutes: Math.round(OTP_TTL_MS / 60000),
  });
  if (!render.ok && process.env.OTP_DEV_ECHO !== "1") {
    console.error(
      `[otp] CODE_SEND_FAILED on resend for ${maskEmail(row.email)}: ${render.error}`,
    );
    throw new OtpError(
      503,
      "CODE_SEND_FAILED",
      "We couldn't email your verification code. Please try again in a few minutes.",
    );
  }
  console.log(`[otp] resent code for ${maskEmail(row.email)} via ${render.provider}`);
  return {
    challengeId: updated.id,
    purpose: row.purpose as OtpPurpose,
    maskedEmail: maskEmail(row.email),
    expiresAt: updated.expiresAt.toISOString(),
    resendAvailableAt: new Date(now + OTP_RESEND_COOLDOWN_MS).toISOString(),
  };
}

/** Extract the sender email from an auth request body (login or register). */
export function emailFromAuthBody(bodyBytes: ArrayBuffer | null): string | null {
  if (!bodyBytes || bodyBytes.byteLength === 0) return null;
  try {
    const parsed = JSON.parse(Buffer.from(bodyBytes).toString("utf8"));
    const email = typeof parsed?.email === "string" ? parsed.email.trim().toLowerCase() : "";
    return email && email.includes("@") && email.length <= 320 ? email : null;
  } catch {
    return null;
  }
}
