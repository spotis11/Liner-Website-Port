import { create } from "zustand";
import { api, ApiError, HumanCheckCancelledError } from "@/shared/api";
import {
  clearAuthSession,
  getAuthSession,
  setAuthSession,
  refreshAuthSession,
  runSignOutTasks,
  type AuthTokens,
  type AuthUser,
} from "@/shared/api";
import {
  clearRecoveryBundle,
  getRecoveryBundle,
  recoverAccount,
} from "@/shared/api/recovery";
import { useSavedAccounts } from "../accounts/savedAccounts";
import { playerEngine } from "@/features/player";
import { queryCache } from "@/shared/cache/queryCache";
import {
  clearPersistedScreenCache,
  clearScreenCache,
} from "@/shared/cache/screenCache";
import { useSearchHistoryStore } from "@/features/search/store/searchHistoryStore";
import { prefersSignOutWithLiner, signOutYoutube } from "@/shared/youtube";

export type AuthStatus = "initializing" | "authenticated" | "anonymous";

/** Session minted server-side by /api/auth/discord/callback and handed over in the URL fragment. */
export interface DiscordLoginPayload extends AuthTokens {
  /** durable recovery credential from the callback handoff (rc= param) */
  recoveryToken?: string;
}

export type AuthState = {
  status: AuthStatus;
  user: AuthUser | null;
  initialize: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (
    email: string,
    password: string,
    username: string,
    displayName: string,
  ) => Promise<void>;
  /** guest mode: a real account row in this port's own database — no email/password */
  guestLogin: () => Promise<void>;
  /** OAuth handoff: install a session already minted by /api/auth/discord/callback */
  completeDiscordLogin: (payload: DiscordLoginPayload) => Promise<void>;
  /** merges fields the api just answered into the signed-in user (and the stored session) */
  patchUser: (patch: Partial<AuthUser>) => void;
  /** reads `GET /v1/me` again, e.g. after the avatar changed */
  refreshUser: () => Promise<AuthUser>;
  logout: () => Promise<void>;
  setUser: (user: AuthUser) => void;
  acceptTokens: (tokens: AuthTokens) => void;
};

export const useAuthStore = create<AuthState>((set) => ({
  status: "initializing",
  user: null,
  initialize: async () => {
    const stored = getAuthSession();
    if (!stored) {
      // No live session — but a durable recovery bundle may exist (e.g. the
      // session was dropped on an earlier visit because the server lost it).
      // Try silent recovery before showing the sign-in wall.
      if (await tryRecoverAccount()) return;
      set({ status: "anonymous", user: null });
      return;
    }
    // Zombie session guard: a stored session without a usable refresh token
    // can never renew — it either already fails every authed call or will
    // within minutes. Drop it up front so the next visit is a clean sign-in
    // (the recovery bundle may still bring the account back silently).
    if (!stored.refreshToken || !stored.refreshToken.trim()) {
      setAuthSession(null);
      if (await tryRecoverAccount()) return;
      set({ status: "anonymous", user: null });
      return;
    }
    // Optimistically authenticate if stored user is present
    if (stored.user) {
      set({ status: "authenticated", user: stored.user });
    }
    try {
      const getMePromise = api.getMe();
      const timeoutPromise = new Promise<null>((_, reject) =>
        setTimeout(() => reject(new Error("Auth initialize timeout")), 6000),
      );
      const user = await Promise.race([getMePromise, timeoutPromise]);
      const current = getAuthSession();
      if (current) setAuthSession({ ...current, user: user ?? current.user });
      set({
        status: "authenticated",
        user: user ?? current?.user ?? stored.user,
      });
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.status === 401 || err.status === 403)
      ) {
        // Attempt refresh before clearing session in case access token expired between sessions
        const current = getAuthSession();
        if (current?.refreshToken) {
          try {
            const refreshed = await refreshAuthSession();
            if (refreshed) {
              const retryUser = await api.getMe().catch(() => null);
              const active = getAuthSession();
              if (active)
                setAuthSession({ ...active, user: retryUser ?? active.user });
              set({
                status: "authenticated",
                user:
                  retryUser ?? refreshed.user ?? current.user ?? stored.user,
              });
              return;
            }
          } catch {
            // refresh failed
          }
        }
        // refreshAuthSession already drops the session when the server rejects
        // the refresh token (401/403). Definitive loss = the recovery bundle's
        // moment: silently re-sign in instead of hitting the sign-in wall.
        if (await tryRecoverAccount()) return;
        // still here = the refresh failed for a transient reason (network, 5xx), so keep the user signed in.
        // shortcut: a server answering 400/422 for a dead refresh token keeps a broken session, use logout then
        const remaining = getAuthSession();
        if (remaining?.refreshToken) {
          set({ status: "authenticated", user: remaining.user ?? stored.user });
          return;
        }
        setAuthSession(null);
        set({ status: "anonymous", user: null });
      } else {
        // If it's a network error, timeout, or transient 5xx, preserve authenticated state if we have a stored session
        if (stored.user || stored.accessToken) {
          set({ status: "authenticated", user: stored.user });
        } else {
          setAuthSession(null);
          set({ status: "anonymous", user: null });
        }
      }
    }
  },
  login: async (email, password) => {
    const result = await api.login(email, password);
    queryCache.clear();
    clearScreenCache();
    clearPersistedScreenCache();
    set({ status: "authenticated", user: result.user });
    useSavedAccounts.getState().saveCurrent();
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("library:changed"));
    }
  },
  register: async (email, password, username, displayName) => {
    const result = await api.register(email, password, username, displayName);
    queryCache.clear();
    clearScreenCache();
    clearPersistedScreenCache();
    set({ status: "authenticated", user: result.user });
    useSavedAccounts.getState().saveCurrent();
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("library:changed"));
    }
  },
  guestLogin: async () => {
    // guest mode: a real account row in the website's own database — no
    // email/password, permanent across restarts, private by default
    const result = await api.guestLogin();
    set({ status: "authenticated", user: result.user });
    useSavedAccounts.getState().saveCurrent();
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("library:changed"));
    }
  },
  completeDiscordLogin: async (payload) => {
    // the session was minted server-side by /api/auth/discord/callback and
    // handed over in the URL fragment — install it like every other sign-in
    setAuthSession(payload);
    queryCache.clear();
    clearScreenCache();
    clearPersistedScreenCache();
    set({ status: "authenticated", user: payload.user });
    useSavedAccounts.getState().saveCurrent();
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("library:changed"));
    }
  },
  patchUser: (patch) => {
    const current = getAuthSession();
    if (current) {
      setAuthSession({ ...current, user: { ...current.user, ...patch } });
    }
    set((prev) => ({
      user: prev.user ? { ...prev.user, ...patch } : prev.user,
    }));
  },
  refreshUser: async () => {
    const user = await api.getMe();
    const current = getAuthSession();
    if (current) setAuthSession({ ...current, user });
    set({ user });
    return user;
  },
  acceptTokens: (tokens) => {
    setAuthSession(tokens);
    queryCache.clear();
    clearScreenCache();
    clearPersistedScreenCache();
    set({ status: "authenticated", user: tokens.user });
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("library:changed"));
    }
  },
  setUser: (user) => {
    const current = getAuthSession();
    if (current) setAuthSession({ ...current, user });
    set({ user });
  },
  logout: async () => {
    try {
      window.linerElectron?.closeOverlay?.();
      window.linerElectron?.sendOverlayAction?.({ type: "closeOverlay" });
    } catch {}
    if (
      typeof window !== "undefined" &&
      window.location.hash.includes("/player")
    ) {
      window.location.hash = "#/";
    }
    // flip the UI FIRST: the login screen replaces the app immediately.
    // the teardown (playback stop, server retire, cache clears) used to run
    // before the status flip and took up to ~13s — which read as
    // "logout does nothing" (guest sign-out felt permanently stuck).
    set({ status: "anonymous", user: null });
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("library:changed"));
    }
    void (async () => {
      try {
        await clearAuthSession();
        // intentional sign-out also retires the durable recovery bundle —
        // a signed-out browser must never auto-reconnect the account
        clearRecoveryBundle();
        await clearPlayback();
        if (prefersSignOutWithLiner()) void signOutYoutube().catch(() => {});
        queryCache.clear();
        clearScreenCache();
        clearPersistedScreenCache();
        useSearchHistoryStore.getState().clearHistory();
        await runSignOutTasks(SIGN_OUT_TASKS_TIMEOUT_MS);
      } catch (err) {
        console.error("[auth] background sign-out cleanup failed:", err);
      }
    })();
  },
}));

const PLAYBACK_CLEAR_TIMEOUT_MS = 3_000;
const SIGN_OUT_TASKS_TIMEOUT_MS = 10_000;

async function clearPlayback(): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, PLAYBACK_CLEAR_TIMEOUT_MS);
  });
  try {
    await Promise.race([playerEngine.stopAndClear().catch(() => {}), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

useAuthStore.subscribe((state, previous) => {
  if (state.status === "anonymous" && previous.status !== "anonymous") {
    void clearPlayback();
  }
});

/**
 * Silent account recovery — the client half of the permanent logout fix.
 * Runs only when a durable recovery bundle exists and the session is
 * definitively dead (server lost its session/account rows). On success the
 * user is signed straight back in — never the "create an account" wall.
 */
async function tryRecoverAccount(): Promise<boolean> {
  const bundle = getRecoveryBundle();
  if (!bundle) return false;
  const tokens = await recoverAccount();
  if (!tokens?.user) return false;
  setAuthSession(tokens);
  useAuthStore.setState({ status: "authenticated", user: tokens.user });
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("library:changed"));
  }
  return true;
}

export function getAuthErrorCode(error: unknown): string {
  if (error instanceof HumanCheckCancelledError) return "human_check_cancelled";
  if (!(error instanceof ApiError)) return "server_unavailable";
  if (error.status === 0) return "server_unavailable";
  // the OTP gate's honest block: the mail transport failed, so sign-in is
  // paused — not a generic server outage, say so instead of a 5xx blanket
  if (error.code === "CODE_SEND_FAILED") return "code_send_failed";
  // 5xx and cloudflare 52x: the server is down, not the user's input or connection
  if (error.status >= 500) return "server_error";
  // website-port backend codes (Discord-only accounts, guest handoffs, …)
  if (error.code === "DISCORD_ONLY") return "discord_only";
  if (error.code === "EMAIL_TAKEN" || error.code === "EMAIL_ALREADY_USED")
    return "email_already_used";
  if (error.code === "TAKEN") return "email_already_used";
  if (error.code === "WEAK_PASSWORD") return "weak_password";
  if (error.code === "WRONG_PASSWORD") return "wrong_password";
  if (error.code === "INVALID_CREDENTIALS") return "invalid_credentials";
  if (error.code === "USERNAME_TAKEN") return "username_taken";
  if (error.code === "INVALID_USERNAME") return "invalid_username";
  if (error.code === "INVALID_INPUT") return "invalid_input";
  if (error.code?.startsWith("TURNSTILE_")) return "human_check_failed";
  return "unknown_error";
}

export function authErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return "Unable to reach the server.";
  if (error.code === "CODE_SEND_FAILED")
    return "Liner couldn't email your verification code, so sign-in is paused right now. Please try again in a few minutes.";
  if (error.code === "DISCORD_ONLY")
    return "That account was created with Discord — use the Continue with Discord button to sign in.";
  if (error.code === "INVALID_CREDENTIALS")
    return "Email or password is incorrect.";
  if (error.code === "EMAIL_TAKEN" || error.code === "EMAIL_ALREADY_USED")
    return "This email is already in use.";
  if (error.code === "USERNAME_TAKEN")
    return "This username is already taken. Please choose another.";
  if (error.code === "INVALID_USERNAME")
    return "Username must be 3-30 lowercase characters (a-z, 0-9, _).";
  if (error.code === "WEAK_PASSWORD")
    return "Password must be at least 8 characters.";
  if (error.code === "WRONG_PASSWORD")
    return "Current password is incorrect.";
  // unknown api errors stay generic, never surface raw bodies
  return "Something went wrong. Please try again.";
}
