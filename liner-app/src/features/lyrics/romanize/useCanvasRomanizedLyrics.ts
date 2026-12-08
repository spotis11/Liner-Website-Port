// Bridges AI romanizations into the canvas lyrics renderer — the romanize
// twin of useCanvasTranslations.ts.
//
// The canvas draws the romanized text as its OWN row under the line (see
// buildLines romanizedOf / layoutLines) — separate from the translation
// subtitle, so a Korean song can show pinyin AND the English meaning at the
// same time when both options are on.
//
// This hook reuses the romanize cache the prefetcher fills: when the feature
// is enabled and a cached sheet exists for the current track, every line
// gets its romanization merged in and the canvas draws it. Nothing here
// fetches. Takes the already-translated lyric array as its input so the two
// merges compose (translations first, romanization on top of them).

import { useMemo } from "react";
import type { Lyric } from "@braccato/parsers";
import { useLyricsStore } from "../store/lyricsStore";
import { useRomanizeStore, romanizeCacheKey } from "./romanizeStore";
import { hasNonLatinScript } from "./romanizeLanguage";

function normalizeText(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}

export function useCanvasRomanizedLyrics(base: Lyric[]): Lyric[] {
  const trackId = useLyricsStore((s) => s.currentLyricsTrackId);
  const enabled = useRomanizeStore((s) => s.enabled);
  // subscribe to THIS track's cache entry only — the whole-cache object
  // changes on every unrelated prefetch write, and each new merged-array
  // identity forced the canvas renderer to rebuild mid-song
  const cacheKey = trackId ? romanizeCacheKey(trackId) : null;
  const cachedEntry = useRomanizeStore((s) =>
    cacheKey ? s.cache[cacheKey] : undefined,
  );

  return useMemo(() => {
    if (!enabled || !trackId || base.length === 0) return base;
    const cached = cachedEntry;
    // the cached sheet is aligned against the lyric set that was live when
    // it was fetched — a provider switch with a different line count makes
    // it stale; drop it for this render instead of mis-aligning
    if (!cached || cached.lines.length !== base.length) return base;

    let merged = 0;
    const next = base.map((line, index) => {
      // a provider that ships its own romanization wins — no AI text may
      // override the native data
      if (line.romanization && line.romanization.trim()) return line;
      const romanized = cached.lines[index];
      if (typeof romanized !== "string" || !romanized.trim()) return line;
      const source = String(line.words ?? "");
      const cleaned = romanized.trim();
      // garbage guards: the romanizer's align-fallback (or a lazy model) can
      // return the ORIGINAL line — rendering it would duplicate the line —
      // and it can answer with text that is still not Latin script. Both
      // mean "no romanization for this line": keep the original only.
      if (source.trim() && normalizeText(source) === normalizeText(cleaned)) {
        return line;
      }
      if (hasNonLatinScript(cleaned)) return line;
      merged += 1;
      return { ...line, romanization: cleaned };
    });
    return merged > 0 ? next : base;
  }, [enabled, trackId, cachedEntry, base]);
}
