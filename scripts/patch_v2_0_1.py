#!/usr/bin/env python3
"""v2.0.1 web patch batch — repairs the broken partial patches and adds:

1. main.tsx: the missing installWebFetchProxy import (call was already added)
2. DiscordTab.tsx: repair the JSX the earlier regex patch corrupted
3. WindowControls.tsx + WindowControlsNotch.tsx: render nothing on the
   website port (the fake minimize/maximize/close pill floated over the
   fullscreen player — owner demand: REMOVE WINDOWS CONTROLS)
4. lyricsCanvasRenderer.setLyrics: no more motion.jumpTo(0) — when the AI
   translation lands mid-song the merged lyric array replaces the raw one
   and the rebuild used to fling the scroll back to the top (the "AI
   translation isn't syncing with the original lyrics" report)
5. useCanvasTranslations: subscribe to this track's cache entry only, so
   unrelated prefetch writes never rebuild the merged array
6. AccountSwitcherSection.handleAdd: suspend the live session locally
   (fresh token capture, no server-side retirement) instead of logout()
"""
import pathlib, re, sys

ROOT = pathlib.Path("/home/z/my-project/liner-app/src")
fails = []


def patch(path, old, new, count=1):
    p = ROOT / path
    text = p.read_text(encoding="utf-8")
    if new in text and old not in text:
        print(f"SKIP  {path} (already patched)")
        return
    n = text.count(old)
    if n < count:
        fails.append(f"{path}: pattern not found ({n}x):\n---\n{old}\n---")
        return
    p.write_text(text.replace(old, new, count), encoding="utf-8")
    print(f"OK    {path}")


# --- 1. main.tsx missing import --------------------------------------------
wp = ROOT / "shared/lib/webProxy.ts"
assert "export function installWebFetchProxy" in wp.read_text(), "webProxy export moved?"
patch(
    "main.tsx",
    'import { applyStoredTheme } from "@/shared/utils/storedTheme";\n',
    'import { applyStoredTheme } from "@/shared/utils/storedTheme";\n'
    'import { installWebFetchProxy } from "@/shared/lib/webProxy";\n',
)

# --- 2. DiscordTab corrupted JSX -------------------------------------------
patch(
    "features/settings/ui/tabs/DiscordTab.tsx",
    '    <\n{isWeb && !searchQuery?.trim() ? <DiscordWebConnect /> : null}'
    'div className="flex flex-col gap-[28px]">',
    '    <div className="flex flex-col gap-[28px]">\n'
    "      {isWeb && !searchQuery?.trim() ? <DiscordWebConnect /> : null}",
)

# --- 3. WindowControls: nothing on the web ---------------------------------
patch(
    "features/navigation/ui/WindowControls.tsx",
    "export default function WindowControls(",
    "export default function WindowControls(",
    count=0,
)  # probe only: fails list unused, we regex below
wc = ROOT / "features/navigation/ui/WindowControls.tsx"
text = wc.read_text(encoding="utf-8")
m = re.search(r"export default function WindowControls\([^)]*\)[^{]*\{\n", text)
if not m:
    fails.append("WindowControls.tsx: default export signature not found")
elif "!window.linerElectron" in text.split("export default function WindowControls")[1][:400]:
    print("SKIP  WindowControls.tsx (already patched)")
else:
    text = (
        text[: m.end()]
        + "  // website port: there is no window to minimize/maximize/close — the\n"
        "  // fake controls floated over the fullscreen player lyrics\n"
        "  if (typeof window !== \"undefined\" && !window.linerElectron) return null;\n"
        + text[m.end():]
    )
    wc.write_text(text, encoding="utf-8")
    print("OK    WindowControls.tsx")

patch(
    "features/navigation/ui/WindowControlsNotch.tsx",
    "}: WindowControlsNotchProps) {\n  const { usesNativeControls }",
    "}: WindowControlsNotchProps) {\n"
    "  // website port: the notch pill only ever hosted the fake window\n"
    "  // controls — nothing to show without the desktop bridge\n"
    "  if (typeof window !== \"undefined\" && !window.linerElectron) return null;\n"
    "  const { usesNativeControls }",
)

# --- 4. renderer.setLyrics: keep scroll position ----------------------------
patch(
    "features/lyrics/canvas/lyricsCanvasRenderer.ts",
    "  setLyrics(lyrics: Lyric[]) {\n"
    "    this.scene.setLyrics(lyrics);\n"
    "    this.motion.jumpTo(0);\n"
    "    this.snap();\n"
    "  }",
    "  setLyrics(lyrics: Lyric[]) {\n"
    "    this.scene.setLyrics(lyrics);\n"
    "    // NO motion.jumpTo(0): lyrics can be swapped mid-song when the AI\n"
    "    // translation lands (merged array replaces the raw one) — jumping to\n"
    "    // the top desynced the view from the audio. snap() re-follows the\n"
    "    // active line immediately when following.\n"
    "    this.snap();\n"
    "  }",
)

# --- 5. useCanvasTranslations: per-entry subscription -----------------------
patch(
    "features/lyrics/aiTranslate/useCanvasTranslations.ts",
    "  const cache = useAiTranslateStore((s) => s.cache);\n",
    "  // subscribe to THIS track's cache entry only — the whole-cache object\n"
    "  // changes on every unrelated prefetch write, and each new merged-array\n"
    "  // identity forced the canvas renderer to rebuild mid-song\n"
    "  const cacheKey = trackId\n"
    "    ? translationCacheKey(trackId, provider, targetLang)\n"
    "    : null;\n"
    "  const cachedEntry = useAiTranslateStore((s) =>\n"
    "    cacheKey ? s.cache[cacheKey] : undefined,\n"
    "  );\n",
)
patch(
    "features/lyrics/aiTranslate/useCanvasTranslations.ts",
    "    const cached = cache[translationCacheKey(trackId, provider, targetLang)];\n",
    "",
)
patch(
    "features/lyrics/aiTranslate/useCanvasTranslations.ts",
    "  }, [enabled, trackId, provider, targetLang, cache, lyrics]);",
    "  }, [enabled, trackId, provider, targetLang, cachedEntry, lyrics]);",
)
patch(
    "features/lyrics/aiTranslate/useCanvasTranslations.ts",
    "    if (!cached || cached.lines.length !== lyrics.length) return lyrics;",
    "    const cached = cachedEntry;",
    )

# --- 6. AccountSwitcherSection: suspend instead of retire -------------------
patch(
    "features/settings/ui/tabs/AccountSwitcherSection.tsx",
    'import { useAuthStore } from "@/features/auth";\n',
    'import { useAuthStore } from "@/features/auth";\n'
    'import { setAuthSession } from "@/shared/api";\n'
    'import { queryCache } from "@/shared/cache/queryCache";\n'
    'import { clearPersistedScreenCache, clearScreenCache } from "@/shared/cache/screenCache";\n',
)
patch(
    "features/settings/ui/tabs/AccountSwitcherSection.tsx",
    "  const logout = useAuthStore((state) => state.logout);\n",
    "",
)
patch(
    "features/settings/ui/tabs/AccountSwitcherSection.tsx",
    "  const handleAdd = async () => {\n"
    '    // "add an account" = sign out and use the login screen; the saved list\n'
    "    // deliberately survives sign-out, the new session lands back here\n"
    "    await logout();\n"
    '    navigate("/login", { replace: true });\n'
    "  };",
    "  const handleAdd = async () => {\n"
    '    // "add an account" parks the live session and opens the login screen.\n'
    "    // saveCurrent() re-captures the session with its CURRENT tokens (the\n"
    "    // website refresh flow rotates them — the login-time snapshot in the\n"
    "    // list would never refresh again). The sign-out here is LOCAL ONLY:\n"
    "    // logout() retires the session server-side (/api/auth/logout) and\n"
    "    // kills the parked entry, so switching back later lost access.\n"
    "    saveCurrent();\n"
    "    setAuthSession(null);\n"
    '    useAuthStore.setState({ status: "anonymous", user: null });\n'
    "    queryCache.clear();\n"
    "    clearScreenCache();\n"
    "    clearPersistedScreenCache();\n"
    '    navigate("/login", { replace: true });\n'
    "  };",
)

print()
if fails:
    print("FAILURES:")
    for f in fails:
        print(" *", f)
    sys.exit(1)
print("all patches applied")
