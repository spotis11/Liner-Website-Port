#!/usr/bin/env python3
"""v2.2.3 patch batch:

1. drawLine.ts — AI translations now sing WORD BY WORD: subtitle item i maps
   onto the original sung word at the same fractional position and rides its
   timing through the same tokenHighlight sweep+glow the main words get.
   (v2.2.2 swept the whole row on line-proportional timing — every word lit
   simultaneously, which read as "syncs all at once".)
2. timing.ts — drop the v2.2.2 line-wide subtitleHighlight (superseded).
3. recovery.ts — recoverWithBundle(): recovery against an ARBITRARY saved
   account's stateless recovery token (the global recoverAccount() stays for
   the boot-time path).
4. savedAccounts.ts — the actual "invalid token" fix:
   a. an auth:changed listener re-captures the live session on every token
      rotation, so a parked snapshot never holds an already-consumed
      single-use refresh token (the root cause);
   b. switchTo() falls back to the stateless recovery token when the
      snapshot's refresh token was consumed, and rolls back to the parked
      previous account on failure — a dead saved session can no longer dump
      the whole app into signed-out state.
5. changelog — 2.2.3 entry.
"""
import pathlib, sys

ROOT = pathlib.Path("/home/z/my-project/liner-app/src")
fails = []


def patch(path, old, new):
    p = ROOT / path
    text = p.read_text(encoding="utf-8")
    if new in text and old not in text:
        print(f"SKIP  {path} (already patched)")
        return
    if old not in text:
        fails.append(f"{path}: pattern not found:\n---\n{old[:200]}\n---")
        return
    p.write_text(text.replace(old, new, 1), encoding="utf-8")
    print(f"OK    {path}")


# --- 1. drawLine.ts: per-word translation sweep ------------------------------
patch(
    "features/lyrics/canvas/drawLine.ts",
    """  if (layout.subtitle.length === 0) return;
  ctx.font = subtitleFont(type);
  // translation rows sing with their line: same sweep + glow model as the
  // main words, driven by the line's own timing; before the line starts and
  // on untimed sheets the row keeps its static resting alpha
  const highlight = timed ? subtitleHighlight(line, timeMs, now) : null;
  for (const text of layout.subtitle) {
    if (!highlight || highlight.opacity <= 0 || highlight.clear <= 0) {
      ctx.fillStyle = white(SUBTITLE_ALPHA);
      ctx.fillText(
        text.text,
        text.x,
        Math.round((top + text.baseline) * dpr) / dpr,
      );
      continue;
    }
    const width = Math.max(1, ctx.measureText(text.text).width);
    drawToken(
      { ctx, top, rtl: line.rtl, base: SUBTITLE_ALPHA, remPx: REM_PX, dpr },
      {
        token: {
          text: text.text,
          startMs: line.startMs,
          durationMs: line.durationMs,
          background: false,
          space: false,
        },
        x: text.x,
        baseline: text.baseline,
        width,
      },
      highlight,
    );
  }
}""",
    """  if (layout.subtitle.length === 0) return;
  ctx.font = subtitleFont(type);
  // AI translations sing word-by-word: layoutSubtitle already places each
  // subtitle word separately, so word i maps onto the original sung word at
  // the same fractional position and rides ITS timing through the same
  // tokenHighlight sweep + glow the main words get. Before the line starts
  // and on untimed sheets words keep the static resting alpha.
  const sung = line.tokens.filter(
    (token) => !token.space && !token.background,
  );
  const words = layout.subtitle.length;
  layout.subtitle.forEach((word, index) => {
    const y = Math.round((top + word.baseline) * dpr) / dpr;
    const source = sung[
      words === 1
        ? 0
        : Math.min(
            sung.length - 1,
            Math.round((index * (sung.length - 1)) / (words - 1)),
          )
    ];
    if (!timed || !source) {
      ctx.fillStyle = white(SUBTITLE_ALPHA);
      ctx.fillText(word.text, word.x, y);
      return;
    }
    const synthetic = {
      text: word.text,
      startMs: source.startMs,
      durationMs: Math.max(1, source.durationMs),
      background: false,
      space: false,
    };
    const highlight = tokenHighlight(synthetic, line, timeMs, now);
    if (!highlight || highlight.clear <= 0) {
      ctx.fillStyle = white(SUBTITLE_ALPHA);
      ctx.fillText(word.text, word.x, y);
      return;
    }
    const width = Math.max(1, ctx.measureText(word.text).width);
    drawToken(
      { ctx, top, rtl: line.rtl, base: SUBTITLE_ALPHA, remPx: REM_PX, dpr },
      {
        token: synthetic,
        x: word.x,
        baseline: word.baseline,
        width,
      },
      highlight,
    );
  });
}""",
)

# drawLine.ts import back to plain tokenHighlight
patch(
    "features/lyrics/canvas/drawLine.ts",
    'import { subtitleHighlight, tokenHighlight } from "./timing";',
    'import { tokenHighlight } from "./timing";',
)

# --- 2. timing.ts: drop the superseded line-wide highlight -------------------
patch(
    "features/lyrics/canvas/timing.ts",
    """/**
 * Whole-row highlight for subtitle rows (native / AI translations): the
 * sweep and glow ride the LINE's own timing instead of per-word timings,
 * so the translation visibly sings in sync with its original line.
 * Null before the line starts; rides exitFade after it ends.
 */
export function subtitleHighlight(
  line: LyricLineModel,
  timeMs: number,
  now: number,
): TokenHighlight | null {
  const exit = lineExitMs(line);
  if (timeMs < line.startMs || line.startMs > exit) return null;
  const elapsed = timeMs - line.startMs;
  if (timeMs >= exit) {
    const opacity = exitFade(line, timeMs, now);
    if (opacity <= 0) return null;
    return {
      opacity,
      solid: SWIPE_START_TO,
      clear: SWIPE_START_TO,
      glowRem: 0,
    };
  }
  // one virtual token spanning the whole line
  const row: LyricToken = {
    text: "",
    startMs: line.startMs,
    durationMs: Math.max(1, line.durationMs || exit - line.startMs),
    background: false,
    space: false,
  };
  const solid = sweepAt(row, elapsed);
  return {
    opacity: 1,
    solid,
    clear: solid + SWIPE_WIDTH,
    glowRem: glowAt(row, elapsed),
  };
}

export { lineExitMs };""",
    "export { lineExitMs };",
)

# --- 3. recovery.ts: parameterized recovery ----------------------------------
patch(
    "shared/api/recovery.ts",
    """export async function recoverAccount(): Promise<AuthTokens | null> {
  const bundle = getRecoveryBundle();
  if (!bundle) return null;
  try {
    const response = await fetch("/api/auth/recover", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accountId: bundle.accountId,
        recoveryToken: bundle.recoveryToken,
        user: bundle.user,
      }),
    });
    if (response.ok) {
      const next = (await response.json().catch(() => null)) as
        | (AuthTokens & { recovered?: boolean })
        | null;
      if (next?.accessToken && next.user) return next;
      return null;
    }
    if (response.status === 401 || response.status === 403) {
      console.warn("[Auth] recovery bundle rejected — dropping it");
      clearRecoveryBundle();
    }
    return null;
  } catch {
    // server unreachable — keep the bundle, retry on a future visit
    return null;
  }
}""",
    """export type RecoverOutcome = AuthTokens | "rejected" | null;

/**
 * Recovery against an ARBITRARY bundle — used by the account switcher for a
 * saved account whose stateless recovery token is still valid even after the
 * snapshot's single-use refresh token was consumed. Distinct from
 * recoverAccount(): NEVER touches the global bundle (that one belongs to
 * whatever account is live right now).
 *   - AuthTokens -> re-signed in
 *   - "rejected" -> the server definitively refused this bundle (401/403)
 *   - null       -> no bundle / network or 5xx failure — worth retrying
 */
export async function recoverWithBundle(bundle: {
  accountId: string;
  recoveryToken: string;
  user: AuthUser;
}): Promise<RecoverOutcome> {
  try {
    const response = await fetch("/api/auth/recover", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accountId: bundle.accountId,
        recoveryToken: bundle.recoveryToken,
        user: bundle.user,
      }),
    });
    if (response.ok) {
      const next = (await response.json().catch(() => null)) as
        | (AuthTokens & { recovered?: boolean })
        | null;
      if (next?.accessToken && next.user) return next;
      return null;
    }
    if (response.status === 401 || response.status === 403) {
      return "rejected";
    }
    return null;
  } catch {
    // server unreachable — caller may retry on a future visit
    return null;
  }
}

export async function recoverAccount(): Promise<AuthTokens | null> {
  const bundle = getRecoveryBundle();
  if (!bundle) return null;
  const outcome = await recoverWithBundle(bundle);
  if (outcome === "rejected") {
    console.warn("[Auth] recovery bundle rejected — dropping it");
    clearRecoveryBundle();
    return null;
  }
  return outcome === "rejected" ? null : outcome;
}""",
)

# --- 4. savedAccounts.ts: fresh snapshots + recovery fallback ----------------
patch(
    "features/auth/accounts/savedAccounts.ts",
    'import { create } from "zustand";',
    """import { create } from "zustand";
import { recoverWithBundle } from "@/shared/api/recovery";""",
)

# rework switchTo: recovery fallback + rollback to the parked account
patch(
    "features/auth/accounts/savedAccounts.ts",
    """  switchTo: async (id) => {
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
  },""",
    """  switchTo: async (id) => {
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
  },""",
)

# installAccount helper + the auth:changed rotation sync, before the store
patch(
    "features/auth/accounts/savedAccounts.ts",
    "export const useSavedAccounts = create<SavedAccountsState>()((set, get) => ({",
    """/**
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

export const useSavedAccounts = create<SavedAccountsState>()((set, get) => ({""",
)

# --- 5. changelog -------------------------------------------------------------
patch(
    "features/changelog/data/changelog.ts",
    """export const CHANGELOG: ChangelogRelease[] = [
  {
    version: "2.2.2",""",
    """export const CHANGELOG: ChangelogRelease[] = [
  {
    version: "2.2.3",
    date: "2026-11-30",
    title: "Word-by-word translations, account switching that survives",
    entries: [
      {
        type: "fixed",
        text: "AI-translated lyrics now glow word by word, each word riding the timing of the original word sung at that moment — the whole row no longer lights up at once.",
      },
      {
        type: "fixed",
        text: "Switching accounts no longer fails with \\u201cinvalid token\\u201d: saved sessions always keep their newest refresh token, and if one still goes stale the account's recovery credential re-signs it in automatically.",
      },
    ],
  },
  {
    version: "2.2.2",""",
)

print()
if fails:
    print("FAILURES:")
    for f in fails:
        print(" *", f)
    sys.exit(1)
print("part 2 applied")
