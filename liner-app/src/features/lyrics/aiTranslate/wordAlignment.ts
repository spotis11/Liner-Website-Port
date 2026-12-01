// Word alignment for AI translations on word-timed lyrics.
//
// A translation sweeps word by word only when each translated word is tied to
// the sung word it is sung on. This module asks Liner AI for that tie (the
// /api/ai-translate/align route) and stores the result beside the cached
// translation. It never runs for line-synced or plain lyrics: those have no
// per-word timing for a map to point at, so the canvas keeps the char-share
// sweep for them.
//
// The sung-word indices come from the same tokenizer the canvas draws with
// (canvas/tokens.ts), and the translated words are split the way the canvas
// splits the subtitle, so an index means the same word on both sides.

import type { Lyric } from "@braccato/parsers";
import { tokenize } from "../canvas/tokens";
import { isWordMap } from "../canvas/subtitleTiming";
import { useLyricsStore } from "../store/lyricsStore";
import { useAiTranslateStore } from "./aiTranslateStore";

const ALIGN_ROUTE = "/api/ai-translate/align";
// The route runs chunks in parallel with its own 15 s per-chunk timeout and a
// split retry, so a full song can take a few round-trips.
const ALIGN_TIMEOUT_MS = 90_000;

interface AlignItem {
  units: string[];
  words: string[];
}

/**
 * The sung words of a word-timed line, in singing order. Null when the line
 * has no per-word timing (line-synced or plain), so there is nothing to map.
 */
export function sungWordsOf(line: Lyric): string[] | null {
  if (line.isInstrumental) return null;
  const parts = line.parts;
  if (!parts || !parts.some((part) => part.durationMs !== 0)) return null;
  const words = tokenize(parts)
    .filter((token) => !token.space && !token.background)
    .map((token) => token.text);
  return words.length > 0 ? words : null;
}

/** The translation's words, split the same way the canvas splits its subtitle. */
export function translationWords(text: string): string[] {
  return text.match(/\S+/g) ?? [];
}

async function requestWordMaps(
  items: AlignItem[],
): Promise<unknown[] | null> {
  try {
    const res = await fetch(ALIGN_ROUTE, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ items }),
      signal: AbortSignal.timeout(ALIGN_TIMEOUT_MS),
    });
    // a failed request is not an answer: null leaves the entry unaligned so a
    // later visit tries again
    if (!res.ok) return null;
    const payload = await res.json();
    const maps = payload?.maps;
    return Array.isArray(maps) && maps.length === items.length ? maps : null;
  } catch {
    return null;
  }
}

// One alignment request per cache entry at a time. Module scope for the same
// reason as the translation inflight map: the fullscreen view remounts on
// track changes and must still see a request the old instance started.
const inflightAlignments = new Map<string, Promise<void>>();

/**
 * Starts word alignment for a cached translation, once per entry. Does nothing
 * when the entry already has maps (even all-null ones), when the lyrics on
 * screen are not the ones the entry was translated from, or when a request is
 * already running for it.
 */
export function ensureWordMaps(trackId: string, cacheKey: string): void {
  if (inflightAlignments.has(cacheKey)) return;
  const store = useAiTranslateStore.getState();
  const entry = store.cache[cacheKey];
  if (!entry || entry.wordMaps !== undefined) return;

  const lyricsState = useLyricsStore.getState();
  if (lyricsState.currentLyricsTrackId !== trackId) return;
  const lyrics = lyricsState.braccatoLyrics;
  if (lyrics.length !== entry.lines.length) return;

  const lines = entry.lines;
  const items: AlignItem[] = [];
  const owners: number[] = [];
  lyrics.forEach((line, index) => {
    const units = sungWordsOf(line);
    const words = translationWords(lines[index] ?? "");
    if (!units || words.length === 0) return;
    items.push({ units, words });
    owners.push(index);
  });

  const wordMaps: (number[] | null)[] = lines.map((): number[] | null => null);
  if (items.length === 0) {
    store.attachWordMaps(cacheKey, lines, wordMaps);
    return;
  }

  const run = async () => {
    try {
      const maps = await requestWordMaps(items);
      if (!maps) return;
      owners.forEach((lineIndex, i) => {
        const item = items[i];
        const map = maps[i];
        wordMaps[lineIndex] = isWordMap(map, item.words.length, item.units.length)
          ? map
          : null;
      });
      useAiTranslateStore.getState().attachWordMaps(cacheKey, lines, wordMaps);
    } finally {
      inflightAlignments.delete(cacheKey);
    }
  };
  inflightAlignments.set(cacheKey, run());
}
