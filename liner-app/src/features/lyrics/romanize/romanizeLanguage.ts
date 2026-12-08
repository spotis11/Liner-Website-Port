// Detects lyrics written in a non-Latin script — the songs the Romanize
// option exists for (Arabic, Russian, Korean, Chinese, Japanese, and the
// rest). A line "needs romanization" when any of its words carries a letter
// from one of the non-Latin blocks below; accented Latin (é, ñ, ü) never
// triggers it.

// Unicode blocks whose letters are not Latin script. Ranges only cover
// LETTERS + combining marks — punctuation shared with Latin (e.g. the
// Arabic question mark ؟, CJK brackets) sits in symbol blocks we do not
// list, so a mostly-Latin line with one exotic punctuation mark stays Latin.
const NON_LATIN_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x0370, 0x03ff], // Greek and Coptic
  [0x0400, 0x04ff], // Cyrillic (Russian, Ukrainian, Serbian…)
  [0x0500, 0x052f], // Cyrillic supplement
  [0x0530, 0x058f], // Armenian
  [0x0590, 0x05ff], // Hebrew
  [0x0600, 0x06ff], // Arabic
  [0x0700, 0x074f], // Syriac
  [0x0750, 0x077f], // Arabic supplement
  [0x0780, 0x07bf], // Thaana
  [0x08a0, 0x08ff], // Arabic extended-A
  [0x0900, 0x097f], // Devanagari (Hindi…)
  [0x0980, 0x09ff], // Bengali
  [0x0a00, 0x0a7f], // Gurmukhi
  [0x0a80, 0x0aff], // Gujarati
  [0x0b00, 0x0b7f], // Oriya
  [0x0b80, 0x0bff], // Tamil
  [0x0c00, 0x0c7f], // Telugu
  [0x0c80, 0x0cff], // Kannada
  [0x0d00, 0x0d7f], // Malayalam
  [0x0d80, 0x0dff], // Sinhala
  [0x0e00, 0x0e7f], // Thai
  [0x0e80, 0x0eff], // Lao
  [0x0f00, 0x0fff], // Tibetan
  [0x10a0, 0x10ff], // Georgian
  [0x1100, 0x11ff], // Hangul Jamo
  [0x1e00, 0x1eff], // Greek extended / polytonic
  [0x2f00, 0x2fdf], // Kangxi radicals
  [0x3040, 0x30ff], // Hiragana + Katakana
  [0x3100, 0x312f], // Bopomofo
  [0x3130, 0x318f], // Hangul compatibility Jamo
  [0x3400, 0x4dbf], // CJK extension A
  [0x4e00, 0x9fff], // CJK unified ideographs (Chinese, Kanji, Hanja)
  [0xa960, 0xa97f], // Hangul Jamo extended-A
  [0xac00, 0xd7af], // Hangul syllables (Korean)
  [0xd7b0, 0xd7ff], // Hangul Jamo extended-B
  [0xf900, 0xfaff], // CJK compatibility ideographs
];

function isNonLatin(code: number): boolean {
  let lo = 0;
  let hi = NON_LATIN_RANGES.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const [start, end] = NON_LATIN_RANGES[mid];
    if (code < start) hi = mid - 1;
    else if (code > end) lo = mid + 1;
    else return true;
  }
  return false;
}

/** True when the text carries at least one non-Latin letter. */
export function hasNonLatinScript(text: string): boolean {
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (isNonLatin(code)) return true;
  }
  return false;
}

/**
 * True when the sheet as a whole is worth romanizing: at least one line is
 * written in a non-Latin alphabet (Arabic, Russian, Korean, Chinese…).
 * Romanizing is a whole-sheet request — the LLM passes already-Latin lines
 * through unchanged, so mixed-script songs stay aligned.
 */
export function needsRomanization(sourceLines: string[]): boolean {
  return sourceLines.some((line) => line.trim() && hasNonLatinScript(line));
}
