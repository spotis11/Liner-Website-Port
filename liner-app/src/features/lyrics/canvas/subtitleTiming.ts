// When each translated (subtitle) word sweeps on a word-timed line.
//
// A translation has no timing of its own. Two ways to place it on the sung
// line:
//  - mapped: a word map says which sung word each translated word is sung on,
//    so the word sweeps during that sung word's own time (the sung word is the
//    unit of timing, the translated words are shares of it);
//  - char-share: no usable map, so the words split the whole line's span by
//    their character count and sweep in order.

import type { LyricLineModel } from "./types";

export interface WordSlot {
  startMs: number;
  durationMs: number;
}

function charsOf(word: string): number {
  return Math.max(1, [...word].length);
}

/**
 * Splits the line's span across `words` by character count. The fallback for
 * any translation without a usable word map.
 */
export function charShareSlots(
  words: string[],
  lineStartMs: number,
  spanMs: number,
): WordSlot[] {
  const span = Math.max(1, spanMs);
  const total = words.reduce((sum, word) => sum + charsOf(word), 0);
  let consumed = 0;
  return words.map((word) => {
    const chars = charsOf(word);
    const slot = {
      startMs: lineStartMs + (consumed / total) * span,
      durationMs: Math.max(1, (chars / total) * span),
    };
    consumed += chars;
    return slot;
  });
}

/**
 * A word map is valid when it names one existing sung word per translated
 * word, in order: one entry per word, integers, never decreasing.
 */
export function isWordMap(
  value: unknown,
  wordCount: number,
  unitCount: number,
): value is number[] {
  if (!Array.isArray(value) || value.length !== wordCount) return false;
  let previous = 0;
  return value.every((entry) => {
    if (
      typeof entry !== "number" ||
      !Number.isInteger(entry) ||
      entry < previous ||
      entry >= unitCount
    ) {
      return false;
    }
    previous = entry;
    return true;
  });
}

/**
 * Each translated word sweeps during the sung word it is mapped to. Words that
 * share a sung word split that word's span by character count. Returns null
 * when the map does not fit the words or the sung timing, so the caller falls
 * back to char-share.
 */
export function mappedSlots(
  words: string[],
  map: number[],
  units: WordSlot[],
): WordSlot[] | null {
  if (!isWordMap(map, words.length, units.length)) return null;
  const slots: WordSlot[] = [];
  let index = 0;
  while (index < words.length) {
    const unitIndex = map[index];
    let end = index;
    while (end < words.length && map[end] === unitIndex) end += 1;
    const unit = units[unitIndex];
    if (!unit || !(unit.durationMs > 0)) return null;
    const group = words.slice(index, end);
    const total = group.reduce((sum, word) => sum + charsOf(word), 0);
    let consumed = 0;
    for (const word of group) {
      const chars = charsOf(word);
      slots.push({
        startMs: unit.startMs + (consumed / total) * unit.durationMs,
        durationMs: Math.max(1, (chars / total) * unit.durationMs),
      });
      consumed += chars;
    }
    index = end;
  }
  return slots;
}

/**
 * Where each subtitle word sweeps. A mapped line uses the sung words' own
 * timing; everything else falls back to the char-share sweep — over the SUNG
 * span (first timed word start to last timed word end) when the line has
 * word timing, not the provider's line duration. Providers often stretch
 * line.durationMs to the next line, and sweeping over that inflated span
 * left the translation only partway revealed when the singer stopped.
 * Line-synced sheets have no timed tokens and keep the whole-line span.
 */
export function subtitleSlots(
  line: LyricLineModel,
  words: string[],
): WordSlot[] {
  if (line.subtitleMap) {
    const units = line.tokens
      .filter((token) => !token.space && !token.background)
      .map((token) => ({ startMs: token.startMs, durationMs: token.durationMs }));
    const mapped = mappedSlots(words, line.subtitleMap, units);
    if (mapped) return mapped;
  }
  const sung = line.tokens.filter(
    (token) => !token.space && !token.background && token.durationMs > 0,
  );
  if (sung.length > 0) {
    const startMs = Math.min(...sung.map((token) => token.startMs));
    const endMs = Math.max(
      ...sung.map((token) => token.startMs + token.durationMs),
    );
    if (endMs > startMs) return charShareSlots(words, startMs, endMs - startMs);
  }
  return charShareSlots(words, line.startMs, line.durationMs);
}
