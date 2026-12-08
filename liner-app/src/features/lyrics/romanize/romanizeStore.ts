// Romanize settings + per-track romanization cache.
//
// Romanization writes non-Latin lyrics (Arabic, Russian, Korean, Chinese…)
// beneath the original lines in Latin script so the user can sing along.
// Persisted: the master switch (ON by default — the owner asked for it that
// way) and a bounded cache of finished sheets so reopening a song never
// re-pays the LLM round-trip. Romanization always uses the built-in Liner AI
// (no provider/key surface — it is a transliteration task, not a translation
// provider matrix), so the store is intentionally slimmer than
// aiTranslateStore.

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { debouncedStorage } from "@/shared/utils/storage";

export const ROMANIZE_STORAGE_KEY = "liner_romanize_v1";

export interface CachedRomanization {
  lines: string[];
  at: number;
}

const CACHE_MAX_TRACKS = 40;

interface RomanizeState {
  enabled: boolean;
  cache: Record<string, CachedRomanization>;
  /** transient — which cache key is being fetched right now */
  pendingKey: string | null;
  /** transient — last error message for the lyrics pane */
  lastError: string | null;
  /** bumped by an explicit retry so the fetch effect re-runs on demand */
  retryToken: number;

  setEnabled: (enabled: boolean) => void;
  cacheRomanization: (cacheKey: string, lines: string[]) => void;
  /** drop one stale entry (e.g. fetched against a different lyric set) */
  clearCacheEntry: (cacheKey: string) => void;
  setPendingKey: (key: string | null) => void;
  setLastError: (error: string | null) => void;
  retry: () => void;
  clearCache: () => void;
}

export function romanizeCacheKey(trackId: string): string {
  return `${trackId}::romanize`;
}

export const useRomanizeStore = create<RomanizeState>()(
  persist(
    (set) => ({
      enabled: true,
      cache: {},
      pendingKey: null,
      lastError: null,
      retryToken: 0,

      setEnabled: (enabled) => set({ enabled, lastError: null }),
      cacheRomanization: (cacheKey, lines) =>
        set((state) => {
          const next = { ...state.cache, [cacheKey]: { lines, at: Date.now() } };
          // bound the cache: drop the oldest entries past the cap
          const keys = Object.keys(next);
          if (keys.length > CACHE_MAX_TRACKS) {
            keys
              .sort((a, b) => (next[a]?.at ?? 0) - (next[b]?.at ?? 0))
              .slice(0, keys.length - CACHE_MAX_TRACKS)
              .forEach((k) => delete next[k]);
          }
          return { cache: next };
        }),
      clearCacheEntry: (cacheKey) =>
        set((state) => {
          if (!(cacheKey in state.cache)) return {};
          const next = { ...state.cache };
          delete next[cacheKey];
          return { cache: next };
        }),
      setPendingKey: (pendingKey) => set({ pendingKey }),
      setLastError: (lastError) => set({ lastError }),
      retry: () =>
        set((state) => ({
          retryToken: state.retryToken + 1,
          lastError: null,
        })),
      clearCache: () => set({ cache: {} }),
    }),
    {
      name: ROMANIZE_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => debouncedStorage),
      partialize: (state) => ({
        enabled: state.enabled,
        cache: state.cache,
      }),
    },
  ),
);
