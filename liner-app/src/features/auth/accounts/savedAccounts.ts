import { create } from "zustand";
import { recoverWithBundle } from "@/shared/api/recovery";
import { getAuthSession, setAuthSession } from "@/shared/api";
import { queryCache } from "@/shared/cache/queryCache";
import {
  clearPersistedScreenCache,
  clearScreenCache,
} from "@/shared/cache/screenCache";
import { useAuthStore } from "../store/authStore";
import type { AuthTokens } from "@/shared/contracts";

/**
 * Account switcher (website port fork feature).
 *
 * Keeps up to MAX_SAVED_ACCOUNTS full sessions (tokens included) in this
 * browser. Switching installs the saved tokens of the target account —
 * nothing is signed out server-side, so every account keeps its access
 * (refresh tokens stay valid; sessions are simply parked, not retired).
 *
 * The list lives in its own localStorage key and deliberately survives
 * sign-out: "add an account" = sign out → sign in with the other account →
 * the new session is captured here.
 */

export const MAX_SAVED_ACCOUNTS = 10;
const STORAGE_KEY = "liner.saved_accounts.v1";

export interface SavedAccount {
  /** user id — the dedupe key */
  id: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  tokens: AuthTokens & { recoveryToken?: string };
  savedAt: string;
}

type SaveResult = "saved" | "updated" | "full" | "no-session";

interface PersistedShape {
  accounts: SavedAccount[];
  activeId: string | null;
}

interface SavedAccountsState {
  accounts: SavedAccount[];
  activeId: string | null;
  loaded: boolean;
  load: () => void;
  /** capture (or refresh) the live session in the list — deduped by user id */
  saveCurrent: () => SaveResult;
  /** park the live session, install the saved tokens of `id` */
  switchTo: (id: string) => Promise<boolean>;
  /** drop a saved account — the live session is never dropped by this */
  remove: (id: string) => void;
}

function readPersisted(): PersistedShape {
  if (typeof window === "undefined") return { accounts: [], activeId: null };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { accounts: [], activeId: null };
    const parsed = JSON.parse(raw) as PersistedShape | null;
    if (!parsed || !Array.isArray(parsed.accounts)) {
      return { accounts: [], activeId: null };
    }
    return {
      accounts: parsed.accounts.filter(
        (account) =>
          account &&
          typeof account.id === "string" &&
          account.tokens?.refreshToken,
      ),
      activeId: typeof parsed.activeId === "string" ? parsed.activeId : null,
    };
  } catch {
    return { accounts: [], activeId: null };
  }
}

function persist(state: { accounts: SavedAccount[]; activeId: string | null }) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // storage full / disabled — the switcher degrades to in-memory only
  }
}

function userOf(tokens: AuthTokens | null) {
  return tokens?.user ?? null;
}

/**
 * Install a saved account as the live session: swap tokens, clear the
 * previous account's cached screens, then verify the session actually
 * breathes (a profile fetch — an expired access token triggers the normal
 * refresh). When the snapshot's refresh token turns out consumed (single-use
 * rotation), the account's STATELESS recovery token is the second chance —
 * it does not rotate, so it re-mints a session for the same account even
 * years later. Returns false when the account is unreachable, with the
 * session left signed-out for switchTo() to roll back.
 */
async function installAccount(account: SavedAccount): Promise<boolean> {
  setAuthSession(account.tokens);
  const store = useSavedAccounts.getState();
  store.saveCurrent();
  useSavedAccounts.setState({ activeId: account.id });
  persist({
    accounts: useSavedAccounts.getState().accounts,
    activeId: account.id,
  });

  // same gates as every sign-in: cached screens belong to the old account
  queryCache.clear();
  clearScreenCache();
  clearPersistedScreenCache();
  useAuthStore.setState({
    status: "authenticated",
    user: account.tokens.user,
  });

  try {
    await useAuthStore.getState().refreshUser();
  } catch {
    // a dead refresh already dropped the session inside the auth client
  }
  const live = getAuthSession();
  if (live && userOf(live)?.id === account.id) return true;

  if (account.tokens.recoveryToken && account.tokens.user) {
    const outcome = await recoverWithBundle({
      accountId: account.id,
      recoveryToken: account.tokens.recoveryToken,
      user: account.tokens.user,
    });
    if (outcome && outcome !== "rejected") {
      setAuthSession(outcome);
      useAuthStore.setState({
        status: "authenticated",
        user: outcome.user ?? account.tokens.user,
      });
      // capture the fresh session (and its new refresh token) in the list
      useSavedAccounts.getState().saveCurrent();
      return true;
    }
  }
  return false;
}

// Token rotations emit auth:changed. Re-capture the live session on every
// rotation so the list ALWAYS holds the newest refresh token of the active
// account — a snapshot saved with a refresh token that got consumed later is
// exactly how "switch back" used to die with 401 INVALID_REFRESH_TOKEN.
if (typeof window !== "undefined") {
  window.addEventListener("auth:changed", () => {
    if (useSavedAccounts.getState().accounts.length === 0) return;
    useSavedAccounts.getState().saveCurrent();
  });
}

export const useSavedAccounts = create<SavedAccountsState>()((set, get) => ({
  accounts: [],
  activeId: null,
  loaded: false,
  load: () => {
    const persisted = readPersisted();
    set({
      accounts: persisted.accounts,
      activeId: persisted.activeId,
      loaded: true,
    });
  },
  saveCurrent: () => {
    const tokens = getAuthSession() as (AuthTokens & { recoveryToken?: string }) | null;
    const user = userOf(tokens);
    if (!tokens || !user?.id) return "no-session";

    const { accounts } = get();
    const existingIndex = accounts.findIndex((account) => account.id === user.id);
    if (existingIndex === -1 && accounts.length >= MAX_SAVED_ACCOUNTS) {
      return "full";
    }
    const entry: SavedAccount = {
      id: user.id,
      username: user.username ?? null,
      displayName: user.displayName ?? null,
      avatarUrl: user.avatarUrl ?? null,
      tokens,
      savedAt: new Date().toISOString(),
    };
    const next =
      existingIndex === -1
        ? [...accounts, entry]
        : accounts.map((account, index) =>
            index === existingIndex ? entry : account,
          );
    set({ accounts: next, activeId: user.id });
    persist({ accounts: next, activeId: user.id });
    return existingIndex === -1 ? "saved" : "updated";
  },
  switchTo: async (id) => {
    const { accounts, saveCurrent } = get();
    const target = accounts.find((account) => account.id === id);
    if (!target) return false;

    const current = getAuthSession();
    const previousUserId = userOf(current)?.id ?? null;
    // park the live session first so no account ever loses access
    if (previousUserId && previousUserId !== id) saveCurrent();

    const ok = await installAccount(target);
    if (ok) {
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("library:changed"));
      }
      return true;
    }
    // the saved session is dead (its single-use refresh token was consumed
    // while the account was live before this snapshot went stale, and its
    // recovery token is gone too). Roll back to the freshly parked previous
    // account — a failed switch must never dump the app into signed-out.
    const parked =
      previousUserId && previousUserId !== id
        ? get().accounts.find((account) => account.id === previousUserId)
        : null;
    if (parked) await installAccount(parked);
    return false;
  },
  remove: (id) => {
    const { accounts, activeId } = get();
    const next = accounts.filter((account) => account.id !== id);
    const nextActive = activeId === id ? null : activeId;
    set({ accounts: next, activeId: nextActive });
    persist({ accounts: next, activeId: nextActive });
  },
}));
