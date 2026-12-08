import type { LyricPart } from "@braccato/parsers";
import type { LyricToken } from "./types";

const LINE_SYNCED_DELAY_MS = 50;
const SPACE = /^\s+$/u;

export interface WordGroup {
  background: boolean;
  tokens: LyricToken[];
}

export type LineItem = WordGroup | LyricToken;

// CJK scripts write no spaces between words: a whole Korean/Japanese/Chinese
// sentence matches /\S+/ as ONE chunk, so the highlight lit the entire line
// at once. Runs of Hangul syllables, kana morae and Han ideographs are split
// character by character — each character becomes its own timed token and
// the glow walks the line one syllable at a time. Latin runs (romanized
// sheets, mixed text) stay whole words.
function isCjkChar(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  return (
    (code >= 0x1100 && code <= 0x11ff) || // Hangul Jamo
    (code >= 0x3040 && code <= 0x30ff) || // Hiragana + Katakana
    (code >= 0x3130 && code <= 0x318f) || // Hangul Compatibility Jamo
    (code >= 0x3400 && code <= 0x4dbf) || // CJK Extension A
    (code >= 0x4e00 && code <= 0x9fff) || // CJK Unified Ideographs
    (code >= 0xa960 && code <= 0xa97f) || // Hangul Jamo Extended-A
    (code >= 0xac00 && code <= 0xd7ff) || // Hangul Syllables + Extended-B
    (code >= 0xf900 && code <= 0xfaff) // CJK Compatibility Ideographs
  );
}

function splitChunk(chunk: string): string[] {
  if (SPACE.test(chunk)) return [chunk];
  const atoms: string[] = [];
  let latinRun = "";
  for (const char of chunk) {
    if (isCjkChar(char)) {
      if (latinRun) {
        atoms.push(latinRun);
        latinRun = "";
      }
      atoms.push(char);
    } else {
      latinRun += char;
    }
  }
  if (latinRun) atoms.push(latinRun);
  return atoms;
}

function splitPart(part: LyricPart): LyricToken[] {
  const chunks = (part.words.match(/\s+|\S+/gu) ?? []).flatMap(splitChunk);
  const letters = chunks
    .filter((chunk) => !SPACE.test(chunk))
    .reduce((total, chunk) => total + chunk.length, 0);
  let cursor = 0;
  return chunks.map((chunk): LyricToken => {
    const background = part.isBackground === true;
    if (SPACE.test(chunk)) {
      return {
        text: chunk,
        startMs: 0,
        durationMs: 0,
        background,
        space: true,
      };
    }
    const at = (offset: number) =>
      part.startTimeMs + Math.round((part.durationMs * offset) / letters);
    const startMs = at(cursor);
    cursor += chunk.length;
    return {
      text: chunk,
      startMs,
      durationMs: at(cursor) - startMs,
      background,
      space: false,
    };
  });
}

export function lineSyncedParts(text: string, startMs: number): LyricPart[] {
  let wordIndex = 0;
  return (text.match(/\s+|\S+/gu) ?? []).flatMap((chunk): LyricPart[] => {
    const parts = splitChunk(chunk).map((atom) => ({
      startTimeMs: startMs + wordIndex * LINE_SYNCED_DELAY_MS,
      words: atom,
      durationMs: 0,
    }));
    if (!SPACE.test(chunk)) wordIndex += parts.length;
    return parts;
  });
}

export function tokenize(parts: LyricPart[]): LyricToken[] {
  return parts.flatMap(splitPart);
}

export function groupTokens(tokens: LyricToken[]): LineItem[] {
  const items: LineItem[] = [];
  let current: WordGroup | null = null;
  for (const token of tokens) {
    if (token.space) {
      current = null;
      items.push(token);
      continue;
    }
    if (!current || current.background !== token.background) {
      current = { background: token.background, tokens: [] };
      items.push(current);
    }
    current.tokens.push(token);
  }
  return items;
}

export function isGroup(item: LineItem): item is WordGroup {
  return "tokens" in item;
}
