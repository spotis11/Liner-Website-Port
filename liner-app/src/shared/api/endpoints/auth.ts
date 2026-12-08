import { setAuthSession } from "../auth-session";
import { call } from "../call";
import { request } from "../http/request";
import { proofBody, proofCredentials, withAuthProof } from "./authProof";
import { resolveOtpGate } from "../auth-otp";
import { normalizeWebsiteSession, normalizeWebsiteUser } from "../websiteUser";
import type {
  AuthTokens,
  AuthUser,
  RecoveryRequestAccepted,
  UsernameAvailability,
} from "@/shared/contracts";

export const authApi = {
  async login(email: string, password: string): Promise<AuthTokens> {
    const raw = await withAuthProof("login", email, (proof) =>
      call(
        "POST /v1/auth/login",
        { body: { email, password, ...proofBody(proof) } },
        { allowRefresh: false, credentials: proofCredentials(proof) },
      ),
    );
    // EMAIL OTP GATE: a gated answer ({ otpRequired: true, ... }) opens the
    // verification screen and only resolves once the emailed code checked
    // out — the session the server vaulted comes back as the final answer.
    const result = await resolveOtpGate(raw);
    setAuthSession(result);
    return result;
  },

  async register(
    email: string,
    password: string,
    username: string,
    displayName: string,
  ): Promise<AuthTokens> {
    const raw = await withAuthProof("register", email, (proof) =>
      call(
        "POST /v1/auth/register",
        {
          body: {
            email,
            password,
            username: username.trim().toLowerCase(),
            displayName: displayName.trim(),
            ...proofBody(proof),
          },
        },
        { allowRefresh: false, credentials: proofCredentials(proof) },
      ),
    );
    // same gate as login — "about to register" also requires the emailed code
    const result = await resolveOtpGate(raw);
    setAuthSession(result);
    return result;
  },

  /**
   * Asks for a password reset link to the email. The api answers the same whether or not the
   * email has an account, so this never tells which.
   */
  requestPasswordReset(email: string): Promise<RecoveryRequestAccepted> {
    return withAuthProof("reset", email, (proof) =>
      call(
        "POST /v1/auth/recovery-link",
        { body: { email, ...proofBody(proof) } },
        { allowRefresh: false, credentials: proofCredentials(proof) },
      ),
    );
  },

  checkUsername(
    username: string,
    signal?: AbortSignal,
  ): Promise<UsernameAvailability> {
    const params = new URLSearchParams({
      username: username.trim().toLowerCase(),
    });
    return request({
      method: "GET",
      path: `/v1/auth/username-available?${params}`,
      signal,
      allowRefresh: false,
    }) as Promise<UsernameAvailability>;
  },

  getMe(): Promise<AuthUser> {
    // website sessions get /v1/me answered locally with the port's
    // historical user shape — normalize before it reaches the UI
    return call("GET /v1/me").then((user) => normalizeWebsiteUser(user));
  },

  /**
   * Guest mode (website port): a real account row minted by this port's own
   * backend — no email/password, permanent across restarts, private by
   * default. Plain /api route, no desktop signature required.
   */
  async guestLogin(): Promise<AuthTokens> {
    const raw = await request({
      method: "POST",
      path: "/api/auth/guest",
      allowRefresh: false,
    });
    const result = normalizeWebsiteSession(raw);
    if (!result) {
      throw new Error("Guest sign-in returned no session");
    }
    setAuthSession(result);
    return result;
  },
};
