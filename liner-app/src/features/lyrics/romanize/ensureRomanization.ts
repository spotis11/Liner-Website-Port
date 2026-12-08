// Shared "make sure this track has a romanization" engine — the romanize
// twin of ensureTranslation.ts (same shape, fewer knobs):
//  - the root-level prefetcher (useRomanizePrefetch in App.tsx) fires the
//    moment lyrics land, so the LLM round-trip finishes long before the user
//    opens the lyrics pane;
//  - the canvas hook reads the persisted cache once it lands.
//
// All deduping lives here: the persisted store cache first, then the
// module-level inflight map (which must survive the fullscreen view
// remounting on every track change — see ensureTranslation.ts).

import { useEffect } from "react";
import { useLyricsStore } from "../store/lyricsStore";
import { usePlayerStore } from "@/features/player/store/playerStore";
import { useRomanizeStore, romanizeCacheKey } from "./romanizeStore";
import { needsRomanization } from "./romanizeLanguage";
import { translateLines, TranslationError } from "../aiTranslate/translate";
import type { TranslateConfig } from "../aiTranslate/translate";

const ROMANIZE_LANG = "romanize";

// In-flight romanization requests, keyed by cache key (track::romanize).
// Module scope, NOT component state — same reason as ensureTranslation.ts.
const inflightRomanizations = new Map<string, Promise<void>>();

// Silent retry policy for the prefetch: one patient retry per track, then
// give up until the user re-triggers (a new track or a settings change).
const RETRY_DELAYS_MS = [5_000];
const failureCounts = new Map<string, number>();

/** @internal test hook — clears the silent-retry bookkeeping */
export function resetRomanizeRetryStateForTests(): void {
  failureCounts.clear();
}

function romanizeConfig(trackId: string): TranslateConfig {
  const config: TranslateConfig = { provider: "liner", targetLang: ROMANIZE_LANG };
  const track = usePlayerStore.getState().currentTrack;
  if (!track || track.id !== trackId) return config;
  return {
    ...config,
    songTitle: track.title ?? "",
    songArtist: track.artists ?? "",
  };
}

export function ensureRomanization(
  trackId: string,
  sourceLines: string[],
): void {
  const store = useRomanizeStore.getState();
  if (!store.enabled) return;

  const cacheKey = romanizeCacheKey(trackId);
  const cached = store.cache[cacheKey];
  if (cached) {
    // the entry is aligned against the lyric set that was live when it was
    // fetched — a provider switch mid-song yields a different line count
    // and makes the entry stale (same contract as ensureTranslation.ts)
    if (cached.lines.length === sourceLines.length) return;
    store.clearCacheEntry(cacheKey);
  }
  if (inflightRomanizations.has(cacheKey)) return;
  if (sourceLines.every((line) => !line.trim())) return;
  // Latin sheets (English, Spanish, Filipino…) never romanize — the whole
  // option exists for lyrics written in other alphabets
  if (!needsRomanization(sourceLines)) return;

  const run = async () => {
    const current = useRomanizeStore.getState();
    current.setPendingKey(cacheKey);
    try {
      const romanized = await translateLines(
        sourceLines,
        romanizeConfig(trackId),
      );
      const after = useRomanizeStore.getState();
      // cache unconditionally: pendingKey may have moved on to a newer
      // track's fetch (same contract as ensureTranslation.ts)
      after.cacheRomanization(cacheKey, romanized);
      failureCounts.delete(cacheKey);
      if (after.pendingKey === cacheKey) after.setPendingKey(null);
    } catch (error) {
      const after = useRomanizeStore.getState();
      if (after.pendingKey === cacheKey) after.setPendingKey(null);
      // the prefetch stays silent for UI; keep a bounded silent retry so a
      // transient LLM failure does not kill the song's romanization forever
      const failures = failureCounts.get(cacheKey) ?? 0;
      if (failures < RETRY_DELAYS_MS.length) {
        failureCounts.set(cacheKey, failures + 1);
        setTimeout(() => {
          ensureRomanization(trackId, sourceLines);
        }, RETRY_DELAYS_MS[failures]);
      } else {
        failureCounts.delete(cacheKey);
        // after the last retry, surface the reason once (the pane shows it)
        after.setLastError(
          error instanceof TranslationError
            ? error.message
            : error instanceof Error
              ? error.message
              : String(error),
        );
      }
    } finally {
      inflightRomanizations.delete(cacheKey);
    }
  };
  inflightRomanizations.set(cacheKey, run());
}

/**
 * Root-level prefetcher: starts the romanization for the playing track the
 * second its lyrics land. Gated by the master switch — when the user turned
 * Romanize off, nothing here does work they asked the feature not to do.
 * Mounted once from App.tsx next to useAiTranslatePrefetch.
 */
export function useRomanizePrefetch(): void {
  const trackId = useLyricsStore((s) => s.currentLyricsTrackId);
  const lyrics = useLyricsStore((s) => s.braccatoLyrics);
  const enabled = useRomanizeStore((s) => s.enabled);
  const retryToken = useRomanizeStore((s) => s.retryToken);

  useEffect(() => {
    if (!enabled || !trackId) return;
    const sourceLines = lyrics.map((line) => String(line?.words ?? ""));
    ensureRomanization(trackId, sourceLines);
  }, [enabled, trackId, lyrics, retryToken]);
}
