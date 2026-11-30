import { create } from "zustand";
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
    const currentUser = userOf(current);
    // park the live session first so no account ever loses access
    if (currentUser?.id && currentUser.id !== id) saveCurrent();

    setAuthSession(target.tokens);
    set({ activeId: id });
    persist({ accounts, activeId: id });

    // same gates as every sign-in: cached screens belong to the old account
    queryCache.clear();
    clearScreenCache();
    clearPersistedScreenCache();
    useAuthStore.setState({
      status: "authenticated",
      user: target.tokens.user,
    });
    // refresh the profile in the background — a stale saved copy self-heals;
    // if the tokens are dead the normal 401 machinery takes over
    void useAuthStore
      .getState()
      .refreshUser()
      .catch(() => undefined);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("library:changed"));
    }
    return true;
  },
  remove: (id) => {
    const { accounts, activeId } = get();
    const next = accounts.filter((account) => account.id !== id);
    const nextActive = activeId === id ? null : activeId;
    set({ accounts: next, activeId: nextActive });
    persist({ accounts: next, activeId: nextActive });
  },
}));
