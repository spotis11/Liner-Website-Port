// Deterministic romanization for scripts with a stable letter table.
//
// The AI romanizer is the quality path, but it needs a reachable LLM: on
// running.sh the platform LLM endpoint is reset by the datacenter and the
// relay deployment can be down, which used to leave every Russian lyric
// sheet with no romanization at all (the client drops any "romanization"
// that still carries non-Latin letters). Cyrillic transliteration is a
// fixed table, not a model guess, so it backstops the LLM whenever it
// cannot deliver.

const CYRILLIC: Record<string, string> = {
  // Russian
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "zh",
  з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o",
  п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts",
  ч: "ch", ш: "sh", щ: "shch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu",
  я: "ya",
  // Ukrainian / Belarusian
  і: "i", ї: "yi", є: "ye", ґ: "g", ў: "u",
  // Serbian / Macedonian
  ј: "j", љ: "lj", њ: "nj", ћ: "c", ђ: "dj", џ: "dz", ѓ: "gj",
  ќ: "kj", ѕ: "dz",
};

/**
 * Transliterate the Cyrillic in one line (BGN/PCGN-flavored) and keep
 * everything else as-is. Returns null when the line holds no Cyrillic letter
 * at all, so callers can tell "nothing to do" from "romanized".
 */
export function transliterateCyrillic(line: string): string | null {
  let sawCyrillic = false;
  let allUpper = true;
  let out = "";
  for (const char of line) {
    const lower = char.toLowerCase();
    const mapped = CYRILLIC[lower];
    if (mapped === undefined) {
      out += char;
      continue;
    }
    sawCyrillic = true;
    if (char !== char.toUpperCase()) allUpper = false;
    if (mapped && char !== lower) {
      out += mapped[0].toUpperCase() + mapped.slice(1);
    } else {
      out += mapped;
    }
  }
  if (!sawCyrillic) return null;
  // an all-caps line ("ДИНАСТИЯ") romanizes all-caps ("DINASTIYA"), not
  // "DINASTIYa" - mixed case keeps the per-word capital
  return allUpper ? out.toUpperCase() : out;
}

/** True when the text still carries a letter outside the Latin script. */
export function hasNonLatinLetters(text: string): boolean {
  return /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(text);
}
