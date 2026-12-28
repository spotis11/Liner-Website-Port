import type { AuthTokens, AuthUser } from "../contracts";
import { signApiRequest, syncServerTime } from "./requestSigner";
import { rememberRecovery } from "./recovery";
import { normalizeWebsiteUser } from "./websiteUser";

export type { AuthTokens, AuthUser };

/**
 * Website sessions (Discord OAuth / guest / local email accounts) are minted
 * by this port's own backend: `at_`/`rt_` tokens that rotate against
 * /api/auth/refresh and retire against /api/auth/logout — no desktop HMAC
 * signature. Upstream Liner sessions keep the signed /v1 flow byte-for-byte.
 */
export type WebAuthTokens = AuthTokens & {
  recoveryToken?: string;
  expiresAt?: number | string;
};

export function isWebsiteSession(s: AuthTokens | null): boolean {
  return (
    !!s &&
    (s.refreshToken.startsWith("rt_") || s.accessToken.startsWith("at_"))
  );
}

/**
 * True when the stored session belongs to this port's own sign-in
 * (at_/rt_ tokens) rather than an upstream Liner account. Website-only
 * settings (authenticator, password, email) can only work on the former.
 */
export function hasWebsiteSession(): boolean {
  return isWebsiteSession(getAuthSession());
}

import { getApiBaseUrl } from "./baseUrl";
import { buildRoute } from "./route";

const STORAGE_KEY = "liner_auth_session";
const DEAD_REFRESH_CODES = new Set([
  "INVALID_REFRESH_TOKEN",
  "REFRESH_SESSION_EXPIRED",
]);
const REFRESH_ATTEMPTS = 2;

type MainAuthBridge = NonNullable<
  NonNullable<Window["linerElectron"]>["authSession"]
>;

let session: AuthTokens | null = null;
let loadedFromMain = false;
let unsubscribeMain: (() => void) | null = null;
let refreshPromise: Promise<AuthTokens | null> | null = null;
/**
 * In-memory age tracking for sessions whose expiry metadata is missing.
 * When accessTokenExpiresAt is absent/unparseable the proactive refresh in
 * getValidAccessToken never fires, so a long-lived tab would keep sending a
 * stale token (the rest of the app silently heals via the 401 retry in
 * executeRequest, but one-shot callers do not). We remember when the current
 * session object was adopted and force a refresh once it ages past
 * UNKNOWN_EXPIRY_REFRESH_AFTER_MS.
 */
let sessionSetAtMs: number | null = null;
const UNKNOWN_EXPIRY_REFRESH_AFTER_MS = 5 * 60_000;

function mainBridge(): MainAuthBridge | null {
  if (typeof window === "undefined") return null;
  return window.linerElectron?.authSession ?? null;
}

function readLocal(): AuthTokens | null {
  if (typeof window === "undefined") return null;
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value ? (JSON.parse(value) as AuthTokens) : null;
  } catch {
    return null;
  }
}

function dropLocal(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {}
}

function emit() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("auth:changed"));
  }
}

function adopt(next: AuthTokens | null): void {
  const changed =
    session?.refreshToken !== next?.refreshToken ||
    session?.accessToken !== next?.accessToken;
  session = next;
  if (changed) emit();
}

function followMain(bridge: MainAuthBridge): void {
  if (!unsubscribeMain) {
    unsubscribeMain = bridge.onChange((next) =>
      adopt(next as AuthTokens | null),
    );
  }
}

function loadFromMain(bridge: MainAuthBridge): AuthTokens | null {
  followMain(bridge);
  let stored: AuthTokens | null = null;
  try {
    stored = bridge.get() as AuthTokens | null;
  } catch (err) {
    console.error("[Auth] reading the stored session failed:", err);
  }
  const legacy = readLocal();
  if (legacy) {
    dropLocal();
    if (!stored && legacy.refreshToken) {
      void bridge.set(legacy);
      stored = legacy;
    }
  }
  loadedFromMain = true;
  return stored;
}

export function getAuthSession(): AuthTokens | null {
  if (session) return session;
  const bridge = mainBridge();
  if (bridge) {
    if (!loadedFromMain) session = loadFromMain(bridge);
    return session;
  }
  session = readLocal();
  return session;
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY || mainBridge()) return;
    session = readLocal();
    emit();
  });
}

export function setAuthSession(next: AuthTokens | null): void {
  session = next;
  sessionSetAtMs = next ? Date.now() : null;
  // Durable recovery bundle: every session carrying a user + recovery token
  // (login/register/guest/Discord handoff/refresh/profile update) refreshes
  // the client-held identity copy. Dead-session drops pass next=null and
  // keep the bundle — that is exactly the state recovery exists for.
  // Explicit sign-out clears it separately via clearRecoveryBundle().
  if (next?.user) rememberRecovery(next);
  const bridge = mainBridge();
  if (bridge) {
    followMain(bridge);
    loadedFromMain = true;
    dropLocal();
    void bridge
      .set(next)
      .catch((err) => console.error("[Auth] saving the session failed:", err));
  } else if (typeof window !== "undefined") {
    if (next) localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    else dropLocal();
  }
  emit();
}

/**
 * Returns the timestamp in milliseconds when the access token expires,
 * or null if unknown.
 */
export function getSessionExpiryMs(s: AuthTokens | null): number | null {
  if (!s) return null;
  const web = s as WebAuthTokens;
  if (s.accessTokenExpiresAt) {
    const t =
      typeof s.accessTokenExpiresAt === "number"
        ? s.accessTokenExpiresAt
        : new Date(s.accessTokenExpiresAt).getTime();
    if (!isNaN(t) && t > 0) {
      // If t is in seconds (e.g. 10-digit unix timestamp), convert to ms
      return t < 10_000_000_000 ? t * 1000 : t;
    }
  }
  if (web.expiresAt) {
    const t =
      typeof web.expiresAt === "number"
        ? web.expiresAt < 10_000_000_000
          ? web.expiresAt * 1000
          : web.expiresAt
        : new Date(web.expiresAt).getTime();
    if (!isNaN(t) && t > 0) return t;
  }
  return null;
}

/**
 * Returns a valid access token. If a refresh is already in progress, awaits it.
 * If the current access token is about to expire (< 120s) or already expired,
 * proactively triggers a single atomic session refresh and returns the fresh access token.
 */
export async function getValidAccessToken(): Promise<string | null> {
  // If a refresh is ALREADY in flight, await it to prevent concurrent requests from using stale tokens
  if (refreshPromise) {
    const refreshed = await refreshPromise;
    return refreshed?.accessToken ?? getAuthSession()?.accessToken ?? null;
  }

  const current = getAuthSession();
  if (!current?.accessToken) return null;

  const expiresAtMs = getSessionExpiryMs(current);
  // Expiry metadata missing (older sessions, backend responses without
  // accessTokenExpiresAt): proactively refresh once the in-memory session
  // ages out, so long-lived tabs never keep sending a stale token.
  if (
    expiresAtMs === null &&
    sessionSetAtMs !== null &&
    Date.now() - sessionSetAtMs > UNKNOWN_EXPIRY_REFRESH_AFTER_MS
  ) {
    const refreshed = await refreshAuthSession();
    // a failed refresh must not break the caller — the current token is the
    // best we have (one-shot callers retry on 401)
    return refreshed?.accessToken ?? current.accessToken;
  }
  // If token expiry is known and expires in less than 2 minutes (120s), proactively refresh
  if (expiresAtMs !== null && expiresAtMs - Date.now() < 120_000) {
    const refreshed = await refreshAuthSession();
    if (refreshed?.accessToken) return refreshed.accessToken;
    // If refresh failed (e.g. transient network glitch), but token is still within validity window,
    // fallback to current token rather than failing immediately
    if (expiresAtMs > Date.now()) return current.accessToken;
    return null;
  }

  return current.accessToken;
}

export function refreshAuthSession(): Promise<AuthTokens | null> {
  if (refreshPromise) {
    return refreshPromise;
  }

  const current = getAuthSession();
  if (!current?.refreshToken) {
    return Promise.resolve(null);
  }

  refreshPromise = (async () => {
    try {
      const bridge = mainBridge();
      return bridge
        ? await refreshInMain(bridge, current)
        : await refreshHere(current);
    } catch (err) {
      console.error("[Auth] refreshAuthSession request failed:", err);
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

async function refreshInMain(
  bridge: MainAuthBridge,
  current: AuthTokens,
): Promise<AuthTokens | null> {
  const result = await bridge.refresh({
    apiBaseUrl: getApiBaseUrl(),
    refreshToken: current.refreshToken,
  });
  adopt(result.session as AuthTokens | null);
  if (result.outcome === "signed_out") {
    console.warn(
      `[Auth] signed out: refresh token rejected (${result.reason ?? "unknown"})`,
    );
  } else if (result.outcome === "transient") {
    console.warn(
      `[Auth] refresh failed (${result.reason ?? "unknown"}), keeping the session`,
    );
  }
  return result.outcome === "refreshed" || result.outcome === "rotated"
    ? (result.session as AuthTokens | null)
    : null;
}

async function refreshHere(current: AuthTokens): Promise<AuthTokens | null> {
  let reason = "";
  for (let attempt = 0; attempt < REFRESH_ATTEMPTS; attempt++) {
    const response = await postRefresh(current.refreshToken);

    if (response.ok) {
      const next = (await response.json().catch(() => null)) as
        | (WebAuthTokens & Record<string, unknown>)
        | null;
      // A 200 body without a usable access token is NOT a refresh (error-shaped
      // payloads, proxy interference). Keep the session — the caller decides.
      if (!next || typeof next.accessToken !== "string" || !next.accessToken.trim()) {
        console.warn("[Auth] refresh response had no access token, keeping the session");
        return null;
      }
      // Merge field-by-field so a null/undefined value in the response can
      // never wipe good metadata we already hold (e.g. accessTokenExpiresAt).
      const merged: WebAuthTokens = { ...current };
      for (const [key, value] of Object.entries(next)) {
        if (value === undefined || value === null) continue;
        (merged as unknown as Record<string, unknown>)[key] = value;
      }
      merged.user = next.user || current.user;
      // website sessions get the port's historical user shape back from
      // /api/auth/refresh — normalize before it reaches the UI
      if (isWebsiteSession(current)) {
        merged.user = normalizeWebsiteUser(merged.user);
      }
      // If the backend did not say when the new token expires (or the metadata
      // we kept is already stale), assume a conservative 5 minutes so
      // proactive refresh keeps working instead of silently never firing.
      const mergedExpiry = getSessionExpiryMs(merged);
      if (!mergedExpiry || mergedExpiry <= Date.now()) {
        merged.accessTokenExpiresAt = new Date(Date.now() + 5 * 60_000).toISOString();
      }
      setAuthSession(merged);
      return merged;
    }

    if (response.status !== 401 && response.status !== 403) {
      console.warn(
        `[Auth] refresh failed with ${response.status}, keeping the session`,
      );
      return null;
    }

    const rotated = rotatedElsewhere(current.refreshToken);
    if (rotated) return rotated;

    const code = await rejectionCode(response);
    reason = [String(response.status), code].filter(Boolean).join(" ");
    if (DEAD_REFRESH_CODES.has(code)) {
      console.warn(`[Auth] signed out: refresh token rejected (${reason})`);
      if (getAuthSession()?.refreshToken === current.refreshToken) {
        setAuthSession(null);
      }
      return null;
    }
  }
  console.warn(`[Auth] refresh rejected (${reason}), keeping the session`);
  return null;
}

async function postRefresh(refreshToken: string): Promise<Response> {
  const body = JSON.stringify({ refreshToken });
  // WEBSITE sessions (Discord/guest — `at_`/`rt_` tokens minted by this
  // port's own backend) rotate against /api/auth/refresh; upstream Liner
  // sessions rotate against the signed /v1/auth/refresh relay. The rt_ in
  // the body is the tell — the access token may already be expired.
  if (refreshToken.startsWith("rt_") || getAuthSession()?.accessToken?.startsWith("at_")) {
    return fetch(`${getApiBaseUrl()}/api/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
  }
  const route = buildRoute("POST /v1/auth/refresh", {
    body: { refreshToken },
  });
  const signedHeaders = await signApiRequest(
    route.method,
    route.path,
    route.body,
  );
  const response = await fetch(`${getApiBaseUrl()}${route.path}`, {
    credentials: "include",
    method: route.method,
    headers: {
      "Content-Type": "application/json",
      ...signedHeaders,
    },
    body: route.body,
  });
  const dateHeader = response.headers?.get?.("date");
  if (dateHeader) {
    syncServerTime(dateHeader);
  }
  return response;
}

function rotatedElsewhere(usedRefreshToken: string): AuthTokens | null {
  const stored = readLocal();
  if (stored?.refreshToken && stored.refreshToken !== usedRefreshToken) {
    session = stored;
    emit();
    return stored;
  }
  return null;
}

async function rejectionCode(response: Response): Promise<string> {
  try {
    const data = (await response.clone?.().json?.()) as
      Record<string, unknown> | undefined;
    return typeof data?.code === "string" ? data.code : "";
  } catch {
    return "";
  }
}

export async function clearAuthSession(): Promise<void> {
  let current = getAuthSession();
  const expiryMs = getSessionExpiryMs(current);
  if (current && expiryMs !== null && expiryMs <= Date.now()) {
    current = (await refreshAuthSession()) ?? current;
  }
  setAuthSession(null);
  if (!current?.refreshToken) return;
  const body = JSON.stringify({ refreshToken: current.refreshToken });
  if (isWebsiteSession(current)) {
    // website session — retire it on this port's own backend
    await fetch(`${getApiBaseUrl()}/api/auth/logout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${current.accessToken}`,
      },
      body,
    }).catch(() => undefined);
    return;
  }
  const route = buildRoute("POST /v1/auth/logout", {
    body: { refreshToken: current.refreshToken },
  });
  const signedHeaders = await signApiRequest(
    route.method,
    route.path,
    route.body,
  );
  const response = await fetch(`${getApiBaseUrl()}${route.path}`, {
    credentials: "include",
    method: route.method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${current.accessToken}`,
      ...signedHeaders,
    },
    body: route.body,
  }).catch(() => undefined);
  if (response?.headers) {
    const logoutDate = response.headers?.get?.("date");
    if (logoutDate) syncServerTime(logoutDate);
  }
}
