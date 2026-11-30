import type { AuthTokens, AuthUser } from "../contracts";

type WebsitePublicUser = Partial<AuthUser> & Record<string, unknown>;

/**
 * This port's own backend (website sessions: Discord/guest/local accounts)
 * answers with the port's historical PublicUser shape — privacy flags, no
 * passwordChangedAt / createdAt. Normalize to the client contract so the
 * v2.2.0 UI can render website sessions exactly like upstream ones.
 */
export function normalizeWebsiteUser(raw: unknown): AuthUser {
  const u = (raw ?? {}) as WebsitePublicUser;
  return {
    id: String(u.id ?? ""),
    email: typeof u.email === "string" ? u.email : "",
    username: typeof u.username === "string" ? u.username : null,
    displayName: typeof u.displayName === "string" ? u.displayName : null,
    avatarUrl: typeof u.avatarUrl === "string" ? u.avatarUrl : null,
    passwordChangedAt:
      typeof u.passwordChangedAt === "string" ? u.passwordChangedAt : null,
    hasPassword: u.hasPassword === true,
    createdAt:
      typeof u.createdAt === "string"
        ? u.createdAt
        : new Date(0).toISOString(),
  };
}

/**
 * Normalize a session payload minted by this port's own backend
 * (POST /api/auth/guest, the Discord callback handoff, /api/auth/refresh).
 * Returns null when the payload does not carry a usable token pair.
 */
export function normalizeWebsiteSession(raw: unknown): AuthTokens | null {
  const s = (raw ?? {}) as Record<string, unknown>;
  const accessToken = s.accessToken;
  const refreshToken = s.refreshToken;
  if (typeof accessToken !== "string" || !accessToken.trim()) return null;
  if (typeof refreshToken !== "string" || !refreshToken.trim()) return null;
  const tokens: AuthTokens & { recoveryToken?: string } = {
    accessToken,
    refreshToken,
    accessTokenExpiresAt:
      typeof s.accessTokenExpiresAt === "string"
        ? s.accessTokenExpiresAt
        : "",
    user: normalizeWebsiteUser(s.user),
  };
  if (typeof s.recoveryToken === "string" && s.recoveryToken) {
    tokens.recoveryToken = s.recoveryToken;
  }
  return tokens;
}
