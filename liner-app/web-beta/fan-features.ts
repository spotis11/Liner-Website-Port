/*
 * Liner 0.2.20 beta web shell — fan feature layer (DOM side).
 *
 * Runs AFTER the beta app module. One fan feature remains: the AI Translate
 * on/off toggle, mounted as a real app-style NOTCH in the fullscreen player's
 * top-right corner — the mirror of the top-left "Lyrics" notch, using the
 * same SVG-masked glass shape, flush with the corner. No floating chip, no
 * floating panel, no backdrop.
 *
 * Pressing the notch dispatches "liner-ai-translate-toggle" to the renderer's
 * own bridge (features/lyrics/aiTranslate/fanBridge.ts), flipping the same
 * persisted store Settings → AI Translate drives. With translation ON, the
 * app's canvas draws translated subtitle rows right under the original lines,
 * sweeping word by word on the sung words' own timings — syllable by syllable
 * on syllable-synced sheets. OFF removes the translated rows immediately.
 *
 * Button states:
 *   - same-language sheet (lyrics language == selected target, ANY language):
 *     disabled, dimmed, no click/fetch, with the reason in the tooltip —
 *     mirrors the renderer's isNoopTranslation gate for every language.
 *   - translating: says "Translating…" while /api/ai-translate is in flight.
 *   - ON / OFF: reflects window.__linerAiTranslateEnabled (set by fanBridge),
 *     with the persisted store as a boot-time fallback.
 */

import { installCustomPlaylistCovers } from "./customPlaylistCovers";
import { installWebsiteUserBadge } from "./websiteUserBadge";
import { installWrapped } from "./wrapped";

interface FanWin extends Window {
  /** mirrored by the renderer's fanBridge — the app's own AI translate */
  __linerAiTranslateEnabled?: boolean;
  __linerFanState?: {
    track: { id: string; title: string; artist: string; durationMs?: number } | null;
    positionMs: number;
    durationMs?: number;
  };
  __linerFanLyricsRaw?: Map<string, { trackId: string; body: string }>;
}

const w = window as unknown as FanWin;
const doc = document;

const TOGGLE_EVENT = "liner-ai-translate-toggle";
const STATE_EVENT = "liner-ai-translate-state";
const AI_STORE_KEY = "liner_ai_translate_v1";

// ---------------------------------------------------------------------------
// shared helpers
// ---------------------------------------------------------------------------

function lsGet(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function lsSet(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* private mode */ }
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | boolean> = {},
  ...children: (Node | string | null | undefined)[]
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === false || value == null) continue;
    if (key === "text") node.textContent = String(value);
    else if (key === "style") (node as HTMLElement).style.cssText = String(value);
    else node.setAttribute(key, String(value));
  }
  for (const child of children) {
    if (child == null) continue;
    node.appendChild(typeof child === "string" ? doc.createTextNode(child) : child);
  }
  return node;
}

function svgIcon(paths: string): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.style.width = "15px";
  svg.style.height = "15px";
  for (const p of paths.split("|")) {
    const path = doc.createElementNS(ns, "path");
    path.setAttribute("d", p);
    svg.appendChild(path);
  }
  return svg;
}

const ICON_TRANSLATE =
  "M4 5h7|M9 3v2c0 4.4-2.7 7.5-6 8.5|M6 5c0 4 2.5 7 7 8.5|M13 21l4.5-11L22 21|M14.8 17h5.4";

const FAN_CSS = `
.lf-notch-layer{position:absolute;top:0;right:0;pointer-events:none;mask-repeat:no-repeat;-webkit-mask-repeat:no-repeat}
.lf-notch-btn{display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 9px;border:0;border-radius:8px 8px 8px 10px;background:transparent;color:rgba(255,255,255,.6);font:600 12px/1 var(--font-inter),Inter,system-ui,sans-serif;cursor:pointer;white-space:nowrap;transition:background-color .15s,color .15s,transform .1s}
.lf-notch-btn:hover:not(:disabled){background:rgba(255,255,255,.1);color:#fff}
.lf-notch-btn:active:not(:disabled){transform:scale(.96)}
.lf-notch-btn.on{background:rgba(255,255,255,.15);color:#fff}
.lf-notch-btn.on:hover:not(:disabled){background:rgba(255,255,255,.25)}
.lf-notch-btn.busy{background:rgba(255,255,255,.15);color:#d6ffbc;cursor:progress}
.lf-notch-btn.blocked{background:rgba(0,0,0,.3);color:rgba(255,255,255,.35);cursor:not-allowed}
.lf-notch-btn.err:not(.blocked){color:#ffb4ab}
.lf-notch-btn svg{flex:none}
.lf-notch-btn.busy svg{animation:lf-pulse 1s ease-in-out infinite}
@keyframes lf-pulse{0%,100%{opacity:1}50%{opacity:.35}}
`;

// ---------------------------------------------------------------------------
// Notch shape — exact mirror of liner-app/src/shared/ui/Notch.tsx (align="end")
// ---------------------------------------------------------------------------

const R = 8;
const H = 30;
const B = 15;
const PAD_BOTTOM = 4;
const MASK_BLEED = 4;

function notchShape(contentWidth: number) {
  // align="end": flush with the top and right edges, rounded bottom-left
  const width = contentWidth + R;
  const height = H + R;
  const d =
    `M0 0H${width}V${height}` +
    `A${R} ${R} 0 0 0 ${width - R} ${H}` +
    `H${R + B}` +
    `A${B} ${B} 0 0 1 ${R} ${H - B}` +
    `V${R}` +
    `A${R} ${R} 0 0 0 0 0Z`;
  const maskW = width + 2 * MASK_BLEED;
  const maskH = height + 2 * MASK_BLEED;
  const flushBands =
    `<rect width="${maskW}" height="${MASK_BLEED}"/>` +
    `<rect x="${MASK_BLEED + width}" width="${MASK_BLEED}" height="${maskH}"/>`;
  const mask =
    `url("data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${maskW}" height="${maskH}">` +
      `${flushBands}<path transform="translate(${MASK_BLEED} ${MASK_BLEED})" d="${d}"/></svg>`,
    )}")`;
  return { width, height, mask, maskW, maskH };
}

// ---------------------------------------------------------------------------
// lyrics language detection — port of features/lyrics/aiTranslate/
// lyricsLanguage.ts, so the same-language gate covers EVERY supported
// language, not just English. Null detection never disables the button.
// ---------------------------------------------------------------------------

const ENGLISH_WORDS = new Set([
  "the", "and", "you", "your", "yours", "i", "i'm", "i've", "i'll", "i'd",
  "my", "mine", "we", "us", "our", "ours", "he", "him", "his", "she", "her",
  "hers", "they", "them", "their", "theirs", "it", "it's", "its",
  "this", "that", "that's", "these", "those", "there", "here",
  "is", "are", "was", "were", "am", "be", "been", "being",
  "do", "does", "did", "done", "don't", "doesn't", "didn't",
  "have", "has", "had", "haven't", "hasn't", "hadn't",
  "will", "would", "can", "can't", "could", "should", "shall", "may",
  "might", "must", "won't", "wouldn't", "couldn't", "shouldn't",
  "of", "to", "in", "on", "at", "by", "for", "with", "from", "into",
  "over", "under", "after", "before", "again", "about",
  "when", "while", "if", "because", "than", "then", "but", "or", "nor",
  "not", "what", "who", "how", "why", "where", "all", "just", "very",
  "too", "now", "out", "up", "down", "off", "only", "ever", "never",
  "always", "gonna", "wanna", "gotta", "let's", "you're", "you've",
  "you'll", "we're", "we've", "they're", "they've", "he's", "she's",
]);

const LANGUAGE_MARKERS: Record<string, Set<string>> = {
  tl: new Set([
    "ang", "ng", "sa", "na", "ko", "mo", "ako", "ikaw", "hindi", "pa", "lang",
    "mga", "ito", "iyan", "iyon", "yun", "yung", "ba", "din", "rin", "naman",
    "po", "opo", "nang", "kung", "kapag", "dahil", "kaya", "kahit", "hanggang",
    "wala", "may", "meron", "ka", "kita", "si", "ni", "ay", "pano", "paano",
    "bakit", "ganun", "ganyan", "dito", "doon", "noon", "bawat", "lahat",
    "atin", "aking", "iyo", "tayo", "sila", "kanila", "di", "talaga", "sobra",
    "ulit", "sana", "daw", "pala", "nga", "eh", "yata", "kayo", "namin",
    "ngayon", "kundi", "gaano", "gusto", "mahal", "puso", "sinta", "ibig",
    "sayang", "saya",
  ]),
  es: new Set([
    "de", "la", "el", "los", "las", "un", "una", "unos", "unas", "y", "es",
    "son", "por", "para", "con", "del", "al", "se", "su", "sus", "tu", "tus",
    "yo", "mas", "pero", "como", "estoy", "esta", "estas", "fui", "era",
    "quiero", "aqui", "ahi", "mi", "mis", "tuya", "tuyo", "este", "eso",
    "cuando", "porque", "nada", "nunca", "siempre", "tambien", "soy", "eres",
    "somos", "que",
  ]),
  pt: new Set([
    "nao", "uma", "das", "isso", "esse", "essa", "mais", "mas", "meu",
    "minha", "voce", "tudo", "mim", "aquele", "aquela", "agora", "tambem",
    "entao", "muito", "coisa", "saudade", "coracao", "este", "esta", "que", "o",
  ]),
  fr: new Set([
    "je", "tu", "il", "elle", "nous", "vous", "et", "est", "que", "pas",
    "moi", "toi", "pour", "avec", "dans", "sur", "mais", "oui", "mon", "ma",
    "mes", "ton", "tes", "notre", "votre", "leur", "etre", "avoir", "plus",
    "tout", "tous", "toujours", "jamais", "rien", "c'est", "j'ai", "ca",
  ]),
  de: new Set([
    "ich", "und", "nicht", "der", "die", "das", "ist", "mich", "dich", "mir",
    "dir", "du", "er", "sie", "wir", "ein", "eine", "einen", "dem", "den",
    "des", "mit", "fur", "auf", "aus", "bei", "nach", "wie", "wenn", "aber",
    "noch", "nur", "schon", "sehr", "immer", "nie", "auch", "bin", "bist", "haben",
  ]),
  it: new Set([
    "che", "sono", "non", "per", "anche", "io", "lui", "lei", "noi", "voi",
    "loro", "ho", "hai", "abbiamo", "questo", "questa", "quello", "quella",
    "piu", "ma", "con", "senza", "mio", "mia", "tuo", "tua", "suo", "sua",
    "cosa", "come", "dove", "quando", "perche", "solo", "ancora", "sempre",
    "mai", "qui", "ora", "siamo", "siete", "e",
  ]),
  pl: new Set([
    "sie", "ze", "nie", "jest", "jestem", "jestes", "bylo", "byla", "bylem",
    "tez", "czy", "mnie", "ciebie", "tobie", "siebie", "moze", "teraz",
    "bardzo", "juz", "ale", "tak",
  ]),
  tr: new Set([
    "bir", "ben", "sen", "icin", "ama", "cok", "daha", "gibi", "degil", "var",
    "yok", "benim", "senin", "bana", "sana", "seni", "beni", "boyle", "simdi",
    "zaman", "kalbim",
  ]),
  vi: new Set([
    "khong", "cua", "va", "minh", "chung", "toi", "ban", "anh", "em", "gi",
    "roi", "nha", "nhe", "nay", "nhung", "duoc", "da", "khi", "trong", "mot",
    "hai", "nguoi", "dang", "cung", "nhieu", "biet", "yeu",
  ]),
  id: new Set([
    "yang", "dan", "tidak", "sudah", "saja", "juga", "akan", "bisa", "aku",
    "kamu", "kita", "mereka", "ini", "itu", "dengan", "untuk", "pada",
    "karena", "kalau", "banget", "dong", "deh", "kah", "lah", "begitu", "gitu",
    "aja", "tapi", "udah", "gak", "nggak", "saya",
  ]),
};
const SINGLE_CHAR_MARKERS: Record<string, string[]> = { y: ["es"], e: ["it"], o: ["pt"] };
const LATIN_CODES = ["en", ...Object.keys(LANGUAGE_MARKERS)];
const LANG_LABELS: Record<string, string> = {
  en: "English", id: "Indonesian", tl: "Filipino (Tagalog)", zh: "Chinese",
  ja: "Japanese", ko: "Korean", es: "Spanish", fr: "French", de: "German",
  pt: "Portuguese", it: "Italian", ru: "Russian", uk: "Ukrainian", tr: "Turkish",
  pl: "Polish", vi: "Vietnamese", th: "Thai", hi: "Hindi", ar: "Arabic",
};
function languageLabel(code: string): string {
  return LANG_LABELS[code] ?? code.toUpperCase();
}

const MAX_TOKENS = 260;
const MIN_TOKENS = 8;
const WIN_RATIO = 0.1;
const DOMINANCE = 1.3;
const MIN_SCRIPT_CHARS = 2;
const CYRILLIC_TOKEN_WIN_RATIO = 0.2;

function stripDiacritics(token: string): string {
  return token.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function detectLyricsLanguage(lines: string[]): string | null {
  let tokens = 0, latinChars = 0, allChars = 0, cyrillicTokens = 0;
  const scripts = { kana: 0, hangul: 0, han: 0, thai: 0, devanagari: 0, arabic: 0, cyrillic: 0, ukrainian: 0, greek: 0 };
  const hits = new Map<string, number>();
  const hit = (code: string) => hits.set(code, (hits.get(code) ?? 0) + 1);
  const cyrillicSet = new Set<string>();

  for (const text of lines) {
    if (tokens >= MAX_TOKENS) break;
    for (const raw of text.split(/\s+/)) {
      if (!raw) continue;
      const token = raw.toLowerCase().replace(/[^\p{L}'’]/gu, "").replace(/’/g, "'");
      if (!token) continue;
      tokens += 1;
      if (tokens > MAX_TOKENS) break;
      let hasCyrillic = false;
      for (const ch of token) {
        allChars += 1;
        if (/\p{Script=Latin}/u.test(ch)) latinChars += 1;
        else if (/\p{Script=Hiragana}/u.test(ch) || /\p{Script=Katakana}/u.test(ch)) scripts.kana += 1;
        else if (/\p{Script=Hangul}/u.test(ch)) scripts.hangul += 1;
        else if (/\p{Script=Han}/u.test(ch)) scripts.han += 1;
        else if (/\p{Script=Thai}/u.test(ch)) scripts.thai += 1;
        else if (/\p{Script=Devanagari}/u.test(ch)) scripts.devanagari += 1;
        else if (/\p{Script=Arabic}/u.test(ch)) scripts.arabic += 1;
        else if (/\p{Script=Cyrillic}/u.test(ch)) {
          hasCyrillic = true;
          scripts.cyrillic += 1;
          if (/[іїєґ]/u.test(ch)) scripts.ukrainian += 1;
        } else if (/\p{Script=Greek}/u.test(ch)) scripts.greek += 1;
      }
      if (hasCyrillic) cyrillicSet.add(token);
      if (ENGLISH_WORDS.has(token)) hit("en");
      const lookup = token.length === 1 ? undefined : stripDiacritics(token);
      if (lookup) {
        for (const code of Object.keys(LANGUAGE_MARKERS)) {
          if (LANGUAGE_MARKERS[code].has(lookup)) hit(code);
        }
      }
      const single = SINGLE_CHAR_MARKERS[token];
      if (single) for (const code of single) hit(code);
    }
  }
  cyrillicTokens = cyrillicSet.size;

  // Tier 1: scripts decide outright
  if (scripts.kana >= MIN_SCRIPT_CHARS) return "ja";
  if (scripts.hangul >= MIN_SCRIPT_CHARS) return "ko";
  if (scripts.han >= MIN_SCRIPT_CHARS) return "zh";
  if (scripts.thai >= MIN_SCRIPT_CHARS) return "th";
  if (scripts.devanagari >= MIN_SCRIPT_CHARS) return "hi";
  if (scripts.arabic >= MIN_SCRIPT_CHARS) return "ar";
  if (scripts.cyrillic >= MIN_SCRIPT_CHARS &&
      cyrillicTokens / Math.max(1, tokens) >= CYRILLIC_TOKEN_WIN_RATIO) {
    return scripts.ukrainian >= MIN_SCRIPT_CHARS ? "uk" : "ru";
  }
  if (scripts.greek >= MIN_SCRIPT_CHARS) return null;

  // Tier 2: Latin function-word competition
  if (tokens < MIN_TOKENS || latinChars / Math.max(1, allChars) < 0.9) return null;
  let winner: string | null = null, winnerRatio = 0, runnerUpRatio = 0;
  for (const code of LATIN_CODES) {
    const ratio = (hits.get(code) ?? 0) / tokens;
    if (ratio > winnerRatio) { runnerUpRatio = winnerRatio; winner = code; winnerRatio = ratio; }
    else if (ratio > runnerUpRatio) runnerUpRatio = ratio;
  }
  if (winnerRatio < WIN_RATIO || winnerRatio < runnerUpRatio * DOMINANCE) return null;
  return winner;
}

function isNoopTranslation(lines: string[], targetLang: string): boolean {
  const base = targetLang.trim().toLowerCase().split("-")[0];
  if (!base || lines.length === 0) return false;
  const detected = detectLyricsLanguage(lines);
  if (!detected) return false;
  return detected === base || (detected === "tl" && base === "fil");
}

// ---------------------------------------------------------------------------
// lyrics text for language detection (from the shim's SSE sniffer, else relay)
// ---------------------------------------------------------------------------

const META_TAG = /^\[[a-z#]+:[^\]]*\]$/i;
const LRC_TS = /\[(\d{1,2}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;

function linesFromContent(content: string): string[] {
  const out: string[] = [];
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || META_TAG.test(line)) continue;
    LRC_TS.lastIndex = 0;
    let rest = line;
    while (LRC_TS.exec(line)) rest = line.slice(LRC_TS.lastIndex);
    const text = rest.trim();
    if (text && !/^♪+$/.test(text)) out.push(text);
  }
  return out;
}

function linesFromSse(body: string): string[] {
  for (const chunk of body.split(/\n\n/)) {
    const line = chunk.split(/\n/).find((l) => l.startsWith("data: "));
    if (!line) continue;
    try {
      const payload = JSON.parse(line.slice(6)) as {
        type?: string; status?: string;
        candidate?: { lyrics?: { content?: string } };
      };
      const content = payload.candidate?.lyrics?.content;
      if (payload.type === "provider" && payload.status === "found" && content) {
        const lines = linesFromContent(content);
        if (lines.length) return lines;
      }
    } catch { /* skip malformed event */ }
  }
  return [];
}

const lyricsCache = new Map<string, string[]>();
let lyricsFetching = new Set<string>();

function lyricsForCurrentTrack(): { id: string; lines: string[] } | null {
  const id = w.__linerFanState?.track?.id;
  if (!id) return null;
  const cached = lyricsCache.get(id);
  if (cached) return { id, lines: cached };
  const raw = w.__linerFanLyricsRaw?.get(id);
  if (raw) {
    const lines = linesFromSse(raw.body);
    if (lines.length) {
      lyricsCache.set(id, lines);
      return { id, lines };
    }
  }
  // The shim may not have sniffed the stream yet — ask the relay directly.
  if (!lyricsFetching.has(id)) {
    lyricsFetching.add(id);
    const st = w.__linerFanState;
    const params = new URLSearchParams();
    if (st?.track?.title) params.set("title", st.track.title);
    if (st?.track?.artist) params.set("artist", st.track.artist);
    if (st?.track?.durationMs || st?.durationMs) {
      params.set("durationMs", String(st.track.durationMs || st.durationMs));
    }
    fetch(`/v1/tracks/${encodeURIComponent(id)}/lyrics?${params.toString()}`)
      .then((r) => (r.ok ? r.text() : ""))
      .then((body) => {
        if (body) {
          const lines = linesFromSse(body);
          if (lines.length) lyricsCache.set(id, lines);
        }
      })
      .catch(() => { /* best-effort */ })
      .finally(() => { lyricsFetching.delete(id); });
  }
  return null;
}

// ---------------------------------------------------------------------------
// store mirror + in-flight translation detection
// ---------------------------------------------------------------------------

function persistedStore(): { enabled?: boolean; targetLang?: string } {
  try {
    const raw = lsGet(AI_STORE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as { state?: { enabled?: boolean; targetLang?: string } };
    return parsed.state ?? {};
  } catch { return {}; }
}

function translateEnabled(): boolean {
  if (typeof w.__linerAiTranslateEnabled === "boolean") return w.__linerAiTranslateEnabled;
  return persistedStore().enabled !== false;
}

let inflightTranslations = 0;
let lastTranslateErrorAt = 0;

function installFetchWatch(): void {
  const original = w.fetch.bind(w);
  w.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string"
      ? input
      : input instanceof Request ? input.url : String(input);
    const isTranslate = /\/api\/ai-translate(?:[?/]|$)/.test(url) && !url.includes("/align");
    if (isTranslate) inflightTranslations += 1;
    return original(input, init).then(
      (res) => {
        if (isTranslate) {
          inflightTranslations = Math.max(0, inflightTranslations - 1);
          if (!res.ok) lastTranslateErrorAt = Date.now();
          refreshNotch();
        }
        return res;
      },
      (err) => {
        if (isTranslate) {
          inflightTranslations = Math.max(0, inflightTranslations - 1);
          lastTranslateErrorAt = Date.now();
          refreshNotch();
        }
        throw err;
      },
    );
  }) as typeof w.fetch;
}

// ---------------------------------------------------------------------------
// the notch DOM
// ---------------------------------------------------------------------------

let notchRoot: HTMLElement | null = null;
let notchButton: HTMLButtonElement | null = null;
let notchLabel: Text | null = null;
let notchBlur: HTMLElement | null = null;
let notchBg: HTMLElement | null = null;
let notchContent: HTMLElement | null = null;

/** The fullscreen player's top-right corner — the app's OWN container. */
function syncCornerContainer(): HTMLElement | null {
  for (const d of doc.querySelectorAll("div")) {
    const cls = typeof d.className === "string" ? d.className : "";
    if (
      cls.includes("absolute") && cls.includes("top-1.5") &&
      cls.includes("right-1.5") && cls.includes("z-30")
    ) return d;
  }
  return null;
}

function layoutNotch(): void {
  if (!notchRoot || !notchButton || !notchBlur || !notchBg || !notchContent) return;
  const contentWidth = Math.ceil(notchContent.offsetWidth / 2) * 2 || notchButton.offsetWidth + 8;
  const { width, height, mask, maskW, maskH } = notchShape(contentWidth);
  for (const layer of [notchBlur, notchBg]) {
    layer.style.width = `${width}px`;
    layer.style.height = `${height}px`;
    layer.style.maskImage = mask;
    layer.style.webkitMaskImage = mask;
    layer.style.maskSize = `${maskW}px ${maskH}px`;
    layer.style.webkitMaskSize = `${maskW}px ${maskH}px`;
    layer.style.maskPosition = `-${MASK_BLEED}px -${MASK_BLEED}px`;
    layer.style.webkitMaskPosition = `-${MASK_BLEED}px -${MASK_BLEED}px`;
  }
  notchRoot.style.width = `${width}px`;
  notchRoot.style.height = `${H}px`;
  // keep sibling pills (Liner Sync) from sitting under the notch
  const corner = notchRoot.parentElement;
  if (corner) {
    for (const child of Array.from(corner.children)) {
      if (child === notchRoot || child.getAttribute("data-liner-fan") === "ai-notch") continue;
      (child as HTMLElement).style.marginRight = `${width + 6}px`;
    }
  }
}

function refreshNotch(): void {
  if (!notchButton || !notchLabel) return;
  const store = persistedStore();
  const targetLang = store.targetLang ?? "en";
  const enabled = translateEnabled();
  const busy = enabled && inflightTranslations > 0;
  const lyrics = lyricsForCurrentTrack();
  const blocked = Boolean(lyrics && isNoopTranslation(lyrics.lines, targetLang));
  const errored = enabled && Date.now() - lastTranslateErrorAt < 8000;

  notchButton.classList.toggle("on", enabled && !busy && !blocked);
  notchButton.classList.toggle("busy", busy);
  notchButton.classList.toggle("blocked", blocked);
  notchButton.classList.toggle("err", errored);
  notchButton.disabled = blocked || busy;
  notchButton.setAttribute("aria-disabled", blocked ? "true" : "false");
  notchButton.setAttribute("aria-busy", busy ? "true" : "false");
  notchButton.setAttribute("aria-pressed", enabled && !blocked ? "true" : "false");

  const label = blocked
    ? "AI Translate"
    : busy ? "Translating…" : "AI Translate";
  if (notchLabel.textContent !== label) {
    notchLabel.textContent = label;
    layoutNotch();
  }
  const base = targetLang.trim().toLowerCase().split("-")[0] || targetLang;
  notchButton.title = blocked
    ? `Lyrics are already in ${languageLabel(base)} — pick another language to translate`
    : busy ? "Translating…"
    : errored ? "Translation failed — click AI Translate to retry"
    : enabled ? `AI Translate: ON → ${languageLabel(base)}`
    : `AI Translate: OFF → ${languageLabel(base)}`;
}

function injectAiNotch(): void {
  const corner = syncCornerContainer();
  if (!corner || corner.querySelector('[data-liner-fan="ai-notch"]')) return;

  const root = el("div", {
    "data-liner-fan": "ai-notch",
    style: "position:absolute;top:0;right:0;z-index:2;pointer-events:none",
  });
  const blur = el("div", { class: "lf-notch-layer", style: "backdrop-filter:blur(2px);-webkit-backdrop-filter:blur(2px)" });
  const bg = el("div", { class: "lf-notch-layer", style: "background:rgba(0,0,0,.35)" });
  const content = el("div", {
    class: "lf-notch-content",
    style: `position:absolute;top:0;left:${R}px;height:${H - PAD_BOTTOM}px;display:flex;align-items:center;gap:2px;padding:0 2px 0 6px;pointer-events:none`,
  });
  const button = el("button", {
    type: "button",
    class: "lf-notch-btn",
    "aria-label": "AI Translate",
    "data-no-window-drag": "",
    style: "pointer-events:auto",
  });
  const glyph = svgIcon(ICON_TRANSLATE);
  const label = doc.createTextNode("AI Translate");
  button.appendChild(glyph);
  button.appendChild(label);
  button.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (button.disabled) return;
    // an errored translation must not swallow the press: retry by briefly
    // flipping off → on through the bridge (setEnabled clears lastError)
    if (translateEnabled() && Date.now() - lastTranslateErrorAt < 8000) {
      w.dispatchEvent(new Event(TOGGLE_EVENT));
      w.dispatchEvent(new Event(TOGGLE_EVENT));
    } else {
      w.dispatchEvent(new Event(TOGGLE_EVENT));
    }
    lastTranslateErrorAt = 0;
    refreshNotch();
  });
  content.appendChild(button);
  root.appendChild(blur);
  root.appendChild(bg);
  root.appendChild(content);
  corner.appendChild(root);

  notchRoot = root;
  notchButton = button;
  notchLabel = label;
  notchBlur = blur;
  notchBg = bg;
  notchContent = content;
  refreshNotch();
  layoutNotch();
}

w.addEventListener(STATE_EVENT, refreshNotch);

// ---------------------------------------------------------------------------
// boot
// ---------------------------------------------------------------------------

let scanScheduled = false;

function scanDom(): void {
  scanScheduled = false;
  try { injectAiNotch(); } catch { /* injection is best-effort */ }
}

function scheduleScan(): void {
  if (scanScheduled) return;
  scanScheduled = true;
  setTimeout(scanDom, 200);
}

function boot(): void {
  doc.head.appendChild(el("style", { id: "liner-fan-css", text: FAN_CSS }));
  installFetchWatch();
  installCustomPlaylistCovers();
  installWebsiteUserBadge();
  installWrapped();
  scanDom();
  new MutationObserver(scheduleScan).observe(doc.body, { childList: true, subtree: true });
  window.addEventListener("resize", scheduleScan);
  window.addEventListener("scroll", scheduleScan, true);
  // keep language detection, disabled state and "Translating…" in step
  setInterval(refreshNotch, 400);
  // a theme picked in an older build dies here — the app's original canvas
  // is the only fullscreen lyrics from now on
  try { localStorage.removeItem("liner_web_lyric_style"); } catch { /* private mode */ }
}

if (doc.readyState === "loading") {
  doc.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
