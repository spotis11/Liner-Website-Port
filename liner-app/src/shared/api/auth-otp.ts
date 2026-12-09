import type { AuthTokens } from "@/shared/contracts";

/**
 * EMAIL OTP GATE — client seam between the auth endpoints and the
 * verification screen.
 *
 * Since the owner's 2026-12-08 order, /v1/auth/login|register no longer
 * answer with the session directly: the relay vaults it and emails a 6-digit
 * code, answering { otpRequired: true, challengeId, ... } instead. The
 * endpoint layer detects that shape, opens the gate UI and awaits the
 * verified session — mirrors the human-check pattern (shared seam + feature
 * store registering the opener).
 */

/** What the server answers when the code gate engages. */
export interface OtpGateResponse {
  otpRequired: true;
  challengeId: string;
  purpose: "login" | "register";
  maskedEmail: string;
  expiresAt: string;
  resendAvailableAt: string;
  /** "totp" when the gate is the authenticator app instead of email. */
  method?: "totp";
  /** Dev only (OTP_DEV_ECHO=1) — sandbox e2e reads it, production never sets it. */
  devCode?: string;
}

/** The view the gate UI needs (devCode flows through for sandbox e2e). */
export type OtpChallengeView = Omit<OtpGateResponse, "otpRequired">;

type OtpGateOpener = (challenge: OtpGateResponse) => Promise<AuthTokens | null>;

let opener: OtpGateOpener | null = null;

/** Registered once by features/auth/otp's store (like setHumanCheckPrompt). */
export function registerOtpGateOpener(fn: OtpGateOpener | null): void {
  opener = fn;
}

export function isOtpGateResponse(value: unknown): value is OtpGateResponse {
  if (!value || typeof value !== "object") return false;
  const candidate = value as {
    otpRequired?: unknown;
    challengeId?: unknown;
    maskedEmail?: unknown;
  };
  return (
    candidate.otpRequired === true &&
    typeof candidate.challengeId === "string" &&
    typeof candidate.maskedEmail === "string"
  );
}

/**
 * Resolve an auth-endpoint answer: a plain session passes through untouched;
 * a gated answer opens the verification screen and resolves with the session
 * the user received after entering their emailed code. Rejects with
 * "verification_cancelled" when the user backs out (the sign-in stops there —
 * the vaulted session is never handed over without the code).
 */
export async function resolveOtpGate(raw: unknown): Promise<AuthTokens> {
  if (!isOtpGateResponse(raw)) return raw as AuthTokens;
  if (!opener) {
    // No gate UI mounted (headless e2e without the store): fail safe —
    // never unwrap a session that did not pass the code check.
    throw new Error("otp_gate_unavailable");
  }
  const payload = await opener(raw);
  if (!payload) throw new Error("verification_cancelled");
  return payload;
}
