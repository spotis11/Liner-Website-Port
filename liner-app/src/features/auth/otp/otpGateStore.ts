import { create } from "zustand";
import { ApiError } from "@/shared/api";
import { request } from "@/shared/api/http/request";
import { registerOtpGateOpener } from "@/shared/api/auth-otp";
import type {
  OtpChallengeView,
  OtpGateResponse,
} from "@/shared/api/auth-otp";
import type { AuthTokens } from "@/shared/contracts";

/**
 * The code-gate screen state. `open()` is awaited by the auth endpoint layer
 * (endpoints/auth.ts) and resolves with the vaulted session once the user
 * enters the emailed code — or null when they back out.
 */

interface OtpGateState {
  challenge: OtpChallengeView | null;
  submitting: boolean;
  resending: boolean;
  error: string | null;
  errorCode: string | null;
  attemptsLeft: number | null;
  /** ISO instant the resend link unlocks again (60 s server cooldown). */
  resendAvailableAt: string | null;
  open: (challenge: OtpGateResponse) => Promise<AuthTokens | null>;
  submit: (code: string) => Promise<boolean>;
  resend: () => Promise<boolean>;
  clearError: () => void;
  cancel: () => void;
}

let settle: ((payload: AuthTokens | null) => void) | null = null;

function finish(payload: AuthTokens | null) {
  const done = settle;
  settle = null;
  done?.(payload);
}

function codeOf(error: unknown): {
  code: string;
  message: string;
  extra: Record<string, unknown>;
} {
  if (error instanceof ApiError) {
    return {
      code: error.code ?? "otp_failed",
      message: error.message ?? "",
      extra:
        error.details && typeof error.details === "object"
          ? (error.details as Record<string, unknown>)
          : {},
    };
  }
  return { code: "otp_failed", message: "", extra: {} };
}

export const useOtpGateStore = create<OtpGateState>((set, get) => ({
  challenge: null,
  submitting: false,
  resending: false,
  error: null,
  errorCode: null,
  attemptsLeft: null,
  resendAvailableAt: null,

  open: (challenge) => {
    finish(null); // a stale gate never resolves over a fresh one
    const { otpRequired: _ignored, ...view } = challenge;
    set({
      challenge: view,
      submitting: false,
      resending: false,
      error: null,
      errorCode: null,
      attemptsLeft: null,
      resendAvailableAt: challenge.resendAvailableAt ?? null,
    });
    return new Promise<AuthTokens | null>((resolve) => {
      settle = resolve;
    });
  },

  submit: async (code) => {
    const challenge = get().challenge;
    if (!challenge || get().submitting) return false;
    set({ submitting: true, error: null, errorCode: null });
    try {
      const payload = (await request({
        method: "POST",
        path:
          challenge.method === "totp"
            ? "/api/auth/totp/verify"
            : "/api/auth/otp/verify",
        body: JSON.stringify({ challengeId: challenge.challengeId, code }),
        allowRefresh: false,
      })) as AuthTokens;
      set({ challenge: null, submitting: false });
      finish(payload);
      return true;
    } catch (error) {
      const { code: errCode, extra } = codeOf(error);
      set({
        submitting: false,
        errorCode: errCode,
        error:
          errCode === "OTP_INVALID" || errCode === "TOTP_INVALID"
            ? "invalid"
            : errCode === "OTP_EXPIRED" ||
                errCode === "OTP_NOT_FOUND" ||
                errCode === "TOTP_EXPIRED" ||
                errCode === "TOTP_CHALLENGE_INVALID"
              ? "expired"
              : errCode === "OTP_TOO_MANY_ATTEMPTS" ||
                  errCode === "TOTP_REUSED" ||
                  errCode === "TOTP_RATE_LIMITED"
                ? "too_many"
                : errCode === "CODE_SEND_FAILED" || errCode === "otp_unavailable"
                  ? "send_failed"
                  : "invalid",
        attemptsLeft:
          typeof extra.attemptsLeft === "number" ? extra.attemptsLeft : null,
      });
      return false;
    }
  },

  resend: async () => {
    const challenge = get().challenge;
    if (!challenge || get().resending) return false;
    set({ resending: true, error: null, errorCode: null });
    try {
      const next = (await request({
        method: "POST",
        path: "/api/auth/otp/resend",
        body: JSON.stringify({ challengeId: challenge.challengeId }),
        allowRefresh: false,
      })) as OtpGateResponse;
      set({
        resending: false,
        resendAvailableAt: next.resendAvailableAt ?? null,
        challenge: next.challengeId
          ? {
              ...challenge,
              maskedEmail: next.maskedEmail ?? challenge.maskedEmail,
              expiresAt: next.expiresAt ?? challenge.expiresAt,
              resendAvailableAt: next.resendAvailableAt ?? challenge.resendAvailableAt,
            }
          : challenge,
      });
      return true;
    } catch (error) {
      const { code: errCode, extra } = codeOf(error);
      const retryAfter =
        typeof extra.retryAfterSeconds === "number"
          ? extra.retryAfterSeconds
          : null;
      set({
        resending: false,
        // the cooldown answer is informational, not a hard failure
        error: errCode === "OTP_COOLDOWN" ? null : "send_failed",
        errorCode: errCode === "OTP_COOLDOWN" ? null : errCode,
        resendAvailableAt:
          errCode === "OTP_COOLDOWN" && retryAfter
            ? new Date(Date.now() + retryAfter * 1000).toISOString()
            : get().resendAvailableAt,
      });
      return false;
    }
  },

  clearError: () => set({ error: null, errorCode: null, attemptsLeft: null }),

  cancel: () => {
    set({ challenge: null, error: null, errorCode: null });
    finish(null);
  },
}));

// Register with the API seam so endpoints/auth.ts can raise the gate from
// inside the login/register call chain (mirrors setHumanCheckPrompt).
registerOtpGateOpener((challenge) => useOtpGateStore.getState().open(challenge));
