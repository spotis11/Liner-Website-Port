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
 * Deterministic stand-in for an LLM word map: translated word i rides sung
 * word floor(i * sungCount / translatedCount). Without it, the char-share
 * fallback assumed a uniform character rate across the span — so when the
 * sung words are uneven (a long held last word, say), the translation lagged
 * a word behind the vocal and only finished as the original line ended.
 */
export function proportionalWordMap(wordCount: number, unitCount: number): number[] {
  if (wordCount <= 0 || unitCount <= 0) return [];
  return Array.from({ length: wordCount }, (_, i) =>
    Math.min(unitCount - 1, Math.floor((i * unitCount) / wordCount)),
  );
}

/**
 * Where each subtitle word sweeps. A mapped line uses the sung words' own
 * timing; without a map, timed lines ride a proportional word map over the
 * sung words (their uneven durations preserved); line-synced sheets (no
 * timed tokens) fall back to char-share over the sung span when available,
 * else the provider's whole-line span — providers often stretch
 * line.durationMs to the next line, and sweeping over that inflated span
 * left the translation only partway revealed when the singer stopped.
 */
export function subtitleSlots(
  line: LyricLineModel,
  words: string[],
): WordSlot[] {
  const units = line.tokens
    .filter((token) => !token.space && !token.background && token.durationMs > 0)
    .map((token) => ({ startMs: token.startMs, durationMs: token.durationMs }));
  if (line.subtitleMap) {
    const mapped = mappedSlots(words, line.subtitleMap, units);
    if (mapped) return mapped;
  }
  if (units.length > 0) {
    const mapped = mappedSlots(
      words,
      proportionalWordMap(words.length, units.length),
      units,
    );
    if (mapped) return mapped;
    const startMs = Math.min(...units.map((unit) => unit.startMs));
    const endMs = Math.max(...units.map((unit) => unit.startMs + unit.durationMs));
    if (endMs > startMs) return charShareSlots(words, startMs, endMs - startMs);
  }
  return charShareSlots(words, line.startMs, line.durationMs);
}
