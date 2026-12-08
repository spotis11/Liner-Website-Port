// Fixed server-side transliteration tables — the safety net under the LLM
// romanizer. When the AI translator is unreachable (or refuses a script), the
// romanize task falls back to these instead of returning nothing, so Romanize
// keeps working for Arabic, Russian/Cyrillic, Korean, Japanese and Chinese
// lyrics even during a translator outage.
//
// Letter-by-letter quality (not linguistically perfect — no Arabic context
// forms, no Hangul sound-assimilation) but always real Latin text under the
// original words, which is the promise the Romanize row makes.

import { HAN_PINYIN } from "./hanPinyin";

// ---------------------------------------------------------------------------
// Cyrillic — ISO 9-style, with Ukrainian / Serbian / Bulgarian extras
// ---------------------------------------------------------------------------

const CYRILLIC: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "zh",
  з: "z", и: "i", і: "i", ї: "yi", й: "y", к: "k", л: "l", м: "m",
  н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f",
  х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "shch", ъ: "", ы: "y",
  ь: "", э: "e", ю: "yu", я: "ya",
  // Ukrainian
  ґ: "g", є: "e",
  // Serbian / Macedonian
  ђ: "dž", љ: "lj", њ: "nj", ћ: "ć", џ: "dž", ј: "j", ѓ: "ǵ", ќ: "ḱ",
  // Old Church Slavonic / Bulgarian archaic
  ѡ: "ō", ѣ: "vě", ѫ: "ǫ", ѧ: "ę", ѩ: "įę", ѳ: "th", ѵ: "i", ѷ: "ȳ", ѹ: "u",
};

function mapCase(source: string, latin: string): string {
  if (!source || !latin) return latin;
  // uppercase source letter → uppercase latin (ALL-CAPS words stay ALL-CAPS,
  // sentence case stays sentence case)
  if (source === source.toUpperCase() && source !== source.toLowerCase()) {
    return latin.toUpperCase();
  }
  return latin;
}

function translitCyrillic(text: string): string {
  let out = "";
  for (const ch of text) {
    const lower = ch.toLowerCase();
    if (lower in CYRILLIC) out += mapCase(ch, CYRILLIC[lower]);
    else out += ch;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Hangul — algorithmic syllable decomposition (Revised Romanization letters)
// ---------------------------------------------------------------------------

const HANGUL_LEAD = [
  "g", "kk", "n", "d", "tt", "r", "m", "b", "p", "s", "ss", "", "j", "jj",
  "ch", "k", "t", "p", "h",
];
const HANGUL_VOWEL = [
  "a", "ae", "ya", "yae", "eo", "e", "yeo", "ye", "o", "wa", "wae",
  "oe", "yo", "u", "wo", "we", "wi", "yu", "eu", "ui", "i",
];
const HANGUL_TAIL = [
  "", "k", "kk", "ks", "n", "nj", "nh", "t", "l", "lg", "lm", "lb",
  "ls", "lt", "lp", "lh", "m", "p", "bs", "s", "ss", "ng", "j", "ch",
  "k", "t", "p", "t",
];
const HANGUL_JAMO_LEAD: Record<string, string> = {
  "ᄀ": "g", "ᄁ": "kk", "ᄂ": "n", "ᄃ": "d", "ᄄ": "tt", "ᄅ": "r", "ᄆ": "m",
  "ᄇ": "b", "ᄈ": "p", "ᄉ": "s", "ᄊ": "ss", "ᄋ": "", "ᄌ": "j", "ᄍ": "jj",
  "ᄎ": "ch", "ᄏ": "k", "ᄐ": "t", "ᄑ": "p", "ᄒ": "h",
};
const HANGUL_JAMO_TAIL: Record<string, string> = {
  "ᆨ": "k", "ᆨᆨ": "kk", "ᆫ": "n", "ᆮ": "t", "ᆯ": "l", "ᆷ": "m", "ᆸ": "p",
  "ᆺ": "s", "ᆻ": "ss", "ᆼ": "ng", "ᆽ": "j", "ᆾ": "ch", "ᆿ": "k", "ᇀ": "t",
  "ᇁ": "p", "ᇂ": "h",
};
const HANGUL_COMPAT: Record<string, string> = {
  "ㄱ": "g", "ㄲ": "kk", "ㄳ": "ks", "ㄴ": "n", "ㄵ": "nj", "ㄶ": "nh",
  "ㄷ": "d", "ㄸ": "tt", "ㄹ": "r", "ㄺ": "lg", "ㄻ": "lm", "ㄼ": "lb",
  "ㄽ": "ls", "ㄾ": "lt", "ㄿ": "lp", "ㅀ": "lh", "ㅁ": "m", "ㅂ": "b",
  "ㅃ": "pp", "ㅄ": "bs", "ㅅ": "s", "ㅆ": "ss", "ㅇ": "ng", "ㅈ": "j",
  "ㅉ": "jj", "ㅊ": "ch", "ㅋ": "k", "ㅌ": "t", "ㅍ": "p", "ㅎ": "h",
  "ㅏ": "a", "ㅐ": "ae", "ㅑ": "ya", "ㅒ": "yae", "ㅓ": "eo", "ㅔ": "e",
  "ㅕ": "yeo", "ㅖ": "ye", "ㅗ": "o", "ㅘ": "wa", "ㅙ": "wae", "ㅚ": "oe",
  "ㅛ": "yo", "ㅜ": "u", "ㅝ": "wo", "ㅞ": "we", "ㅟ": "wi", "ㅠ": "yu",
  "ㅡ": "eu", "ㅢ": "ui", "ㅣ": "i",
};

function translitHangul(text: string): string {
  let out = "";
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 0xac00 && code <= 0xd7a3) {
      const offset = code - 0xac00;
      const lead = Math.floor(offset / 588);
      const vowel = Math.floor((offset % 588) / 28);
      const tail = offset % 28;
      out += HANGUL_LEAD[lead] + HANGUL_VOWEL[vowel] + HANGUL_TAIL[tail];
    } else if (ch in HANGUL_JAMO_LEAD || ch in HANGUL_COMPAT || ch in HANGUL_JAMO_TAIL) {
      out += HANGUL_JAMO_LEAD[ch] ?? HANGUL_JAMO_TAIL[ch] ?? HANGUL_COMPAT[ch];
    } else {
      out += ch;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Kana — Hepburn, toneless, with yōon + sokuon + long-vowel handling
// ---------------------------------------------------------------------------

const KANA_BASE: Record<string, string> = {
  あ: "a", い: "i", う: "u", え: "e", お: "o",
  か: "ka", き: "ki", く: "ku", け: "ke", こ: "ko",
  が: "ga", ぎ: "gi", ぐ: "gu", げ: "ge", ご: "go",
  さ: "sa", し: "shi", す: "su", せ: "se", そ: "so",
  ざ: "za", じ: "ji", ず: "zu", ぜ: "ze", ぞ: "zo",
  た: "ta", ち: "chi", つ: "tsu", て: "te", と: "to",
  だ: "da", ぢ: "ji", づ: "zu", で: "de", ど: "do",
  な: "na", に: "ni", ぬ: "nu", ね: "ne", の: "no",
  は: "ha", ひ: "hi", ふ: "fu", へ: "he", ほ: "ho",
  ば: "ba", び: "bi", ぶ: "bu", べ: "be", ぼ: "bo",
  ぱ: "pa", ぴ: "pi", ぷ: "pu", ぺ: "pe", ぽ: "po",
  ま: "ma", み: "mi", む: "mu", め: "me", も: "mo",
  や: "ya", ゆ: "yu", よ: "yo",
  ら: "ra", り: "ri", る: "ru", れ: "re", ろ: "ro",
  わ: "wa", ゐ: "wi", ゑ: "we", を: "wo", ん: "n",
  ゔ: "vu",
};
const KANA_COMBO: Record<string, string> = {
  きゃ: "kya", きゅ: "kyu", きょ: "kyo",
  しゃ: "sha", しゅ: "shu", しょ: "sho",
  ちゃ: "cha", ちゅ: "chu", ちょ: "cho",
  にゃ: "nya", にゅ: "nyu", にょ: "nyo",
  ひゃ: "hya", ひゅ: "hyu", ひょ: "hyo",
  みゃ: "mya", みゅ: "myu", みょ: "myo",
  りゃ: "rya", りゅ: "ryu", りょ: "ryo",
  ぎゃ: "gya", ぎゅ: "gyu", ぎょ: "gyo",
  じゃ: "ja", じゅ: "ju", じょ: "jo",
  ぢゃ: "ja", ぢゅ: "ju", ぢょ: "jo",
  びゃ: "bya", びゅ: "byu", びょ: "byo",
  ぴゃ: "pya", ぴゅ: "pyu", ぴょ: "pyo",
  ふぁ: "fa", ふぃ: "fi", ふぇ: "fe", ふぉ: "fo",
  てぃ: "ti", でぃ: "di", とぅ: "tu", うぃ: "wi", うぇ: "we",
  しぇ: "she", ちぇ: "che", じぇ: "je", つぁ: "tsa", つぉ: "tso",
  いぇ: "ye", きぇ: "ke",
};
// build the katakana mirror from the hiragana tables (+0x60 code-point offset)
const KATAKANA_BASE: Record<string, string> = (() => {
  const table: Record<string, string> = {};
  for (const [hira, romaji] of Object.entries(KANA_BASE)) {
    const hiraCode = hira.codePointAt(0)!;
    table[String.fromCodePoint(hiraCode + 0x60)] = romaji;
  }
  table["ヴ"] = "vu";
  return table;
})();
const KATAKANA_COMBO: Record<string, string> = (() => {
  const table: Record<string, string> = {};
  for (const [hira, romaji] of Object.entries(KANA_COMBO)) {
    const codes = [...hira].map((c) => c.codePointAt(0)! + 0x60);
    table[codes.map((c) => String.fromCodePoint(c)).join("")] = romaji;
  }
  table["ヂャ"] = "ja"; table["ヂュ"] = "ju"; table["ヂョ"] = "jo";
  table["ファ"] = "fa"; table["フィ"] = "fi"; table["フェ"] = "fe"; table["フォ"] = "fo";
  table["ティ"] = "ti"; table["ディ"] = "di"; table["トゥ"] = "tu";
  table["ウィ"] = "wi"; table["ウェ"] = "we"; table["ウォ"] = "wo";
  table["シェ"] = "she"; table["チェ"] = "che"; table["ジェ"] = "je";
  return table;
})();
const SMALL_VOWEL: Record<string, string> = {
  ぁ: "a", ぃ: "i", ぅ: "u", ぇ: "e", ぉ: "o",
};

function translitKana(text: string): string {
  let out = "";
  const chars = [...text];
  for (let i = 0; i < chars.length; i++) {
    const two = chars[i] + (chars[i + 1] ?? "");
    const isKata = /[\u30a0-\u30ff]/.test(chars[i]);
    // sokuon: double the next consonant (tsu before ch → t)
    if (chars[i] === "っ" || chars[i] === "ッ") {
      const next = chars[i + 1] ?? "";
      const nextRomaji = KANA_BASE[next] ?? KATAKANA_BASE[next] ??
        KANA_COMBO[next] ?? KATAKANA_COMBO[next] ?? "";
      const first = nextRomaji.charAt(0);
      out += first ? (first === "c" ? "t" : first) : "";
      continue;
    }
    // long-vowel mark: repeat the previous vowel
    if (chars[i] === "ー") {
      const prev = out.slice(-1);
      out += /[aeiou]/.test(prev) ? prev : "";
      continue;
    }
    const combo = isKata ? KATAKANA_COMBO[two] : KANA_COMBO[two];
    if (combo) {
      out += combo;
      i += 1;
      continue;
    }
    const base = isKata ? KATAKANA_BASE[chars[i]] : KANA_BASE[chars[i]];
    if (base) {
      out += base;
      continue;
    }
    const small = SMALL_VOWEL[chars[i]];
    if (small) {
      out += small;
      continue;
    }
    out += chars[i];
  }
  return out;
}

// ---------------------------------------------------------------------------
// Arabic — letter-by-letter ALA-LC-style
// ---------------------------------------------------------------------------

const ARABIC: Record<string, string> = {
  ا: "a", أ: "a", إ: "i", آ: "a", ٱ: "a", ٲ: "a", ٳ: "i", ء: "'", ؤ: "u", ئ: "i",
  ب: "b", ت: "t", ث: "th", ج: "j", ح: "h", خ: "kh", د: "d", ذ: "dh",
  ر: "r", ز: "z", س: "s", ش: "sh", ص: "s", ض: "d", ط: "t", ظ: "z",
  ع: "'", غ: "gh", ف: "f", ق: "q", ك: "k", ل: "l", م: "m", ن: "n",
  ه: "h", و: "w", ي: "y", ة: "h", ى: "a",
  پ: "p", چ: "ch", ژ: "zh", گ: "g", ک: "k", ی: "y", ے: "e",
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
  "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
};
const ARABIC_MARKS = /[\u064b-\u065f\u0670\u06d6-\u06ed]/u; // harakat (short vowels) skipped

function translitArabic(text: string): string {
  let out = "";
  for (const ch of text) {
    if (ARABIC_MARKS.test(ch)) continue;
    out += ARABIC[ch] ?? ch;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Han — toneless pinyin from the generated table
// ---------------------------------------------------------------------------

const HAN_PAIRS: Record<string, string> = (() => {
  const table: Record<string, string> = {};
  const re = /([\u3400-\u9fff])([a-z]+)/gu;
  let m: RegExpExecArray | null;
  while ((m = re.exec(HAN_PINYIN)) !== null) {
    table[m[1]] = m[2];
  }
  return table;
})();

function translitHan(text: string): string {
  let out = "";
  for (const ch of text) {
    const py = HAN_PAIRS[ch];
    out += py ?? ch;
  }
  return out;
}

// ---------------------------------------------------------------------------
// mixed-script dispatch
// ---------------------------------------------------------------------------

const isCyrillic = (c: string) => /[\u0400-\u052f]/u.test(c);
const isGreek = (c: string) => /[\u0370-\u03ff]|[\u1f00-\u1fff]/u.test(c);
const isHangul = (c: string) => /[\u1100-\u11ff\u3130-\u318f\ua960-\ua97f\uac00-\ud7ff]/u.test(c);
const isKana = (c: string) => /[\u3040-\u30ff]/u.test(c);
const isArabic = (c: string) => /[\u0600-\u08ff]/u.test(c);
const isHan = (c: string) => /[\u2f00-\u2fdf\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/u.test(c);

const GREEK: Record<string, string> = {
  α: "a", β: "v", γ: "g", δ: "d", ε: "e", ζ: "z", η: "i", θ: "th",
  ι: "i", κ: "k", λ: "l", μ: "m", ν: "n", ξ: "x", ο: "o", π: "p",
  ρ: "r", σ: "s", ς: "s", τ: "t", υ: "y", φ: "f", χ: "ch", ψ: "ps",
  ω: "o",
  // monotonic accented vowels fold onto their base vowel
  ά: "a", έ: "e", ή: "i", ί: "i", ό: "o", ύ: "y", ώ: "o",
  ϊ: "i", ϋ: "y", ΐ: "i", ΰ: "y",
};

function translitGreek(text: string): string {
  let out = "";
  for (const ch of text) {
    const lower = ch.toLowerCase();
    out += lower in GREEK ? mapCase(ch, GREEK[lower]) : ch;
  }
  return out;
}

/** Romanize a line with the fixed tables; Latin text passes through. */
export function transliterateLine(text: string): string {
  let out = "";
  let run = "";
  let runKind: "cyr" | "gre" | "hang" | "kana" | "ara" | "han" | "other" =
    "other";
  const flush = () => {
    if (!run) return;
    switch (runKind) {
      case "cyr": out += translitCyrillic(run); break;
      case "gre": out += translitGreek(run); break;
      case "hang": out += translitHangul(run); break;
      case "kana": out += translitKana(run); break;
      case "ara": out += translitArabic(run); break;
      case "han": out += translitHan(run); break;
      default: out += run;
    }
    run = "";
  };
  for (const ch of text) {
    const kind = isCyrillic(ch) && !isGreek(ch)
      ? "cyr"
      : isGreek(ch)
        ? "gre"
        : isHangul(ch)
          ? "hang"
          : isKana(ch)
            ? "kana"
            : isArabic(ch)
              ? "ara"
              : isHan(ch)
                ? "han"
                : "other";
    if (kind !== runKind) {
      flush();
      runKind = kind;
    }
    run += ch;
  }
  flush();
  return out;
}

/** True when ≥ 60 % of the letters are a-z (the romanize row's promise). */
export function isMostlyLatin(text: string): boolean {
  let latin = 0;
  let total = 0;
  for (const ch of text) {
    if (/[a-z]/i.test(ch)) latin += 1;
    else if (/\p{L}/u.test(ch)) total += 1;
  }
  return total === 0 || latin / (latin + total) >= 0.6;
}
