/*
 * Liner 0.2.20 beta web shell — fan feature layer (DOM side).
 *
 * Runs AFTER the beta app module. The fan feature lives INSIDE the app's
 * own surface — no floating dock (the owner explicitly rejected one):
 *
 *   AI Translate → a pill in the fullscreen player's top-right corner,
 *                  BESIDE the in-app Liner Sync pill while that is mounted
 *                  (untimed lyrics): the two chips share the corner row.
 *                  When the Liner Sync pill is absent (the loaded lyrics are
 *                  syllable-synced and need no sync button), AI Translate
 *                  takes its place in the corner alone. Opens the translate
 *                  panel: synced translated lyrics under the original lines
 *                  (Liner AI + Google).
 *
 * The other fan features are silent: Discord RPC + lyrics sniffing live in
 * the shim (loaded before the app); the changelog button lives in the app.
 *
 * Data comes from the shim (loaded before the app):
 *   window.__linerFanState  — { status, track, positionMs, durationMs }
 *   window.__linerFanLyricsRaw — Map<trackId, {trackId, body}> (sniffed SSE)
 *   events "liner-web-state" / "liner-web-lyrics"
 */

// ---------------------------------------------------------------------------
// shared helpers
// ---------------------------------------------------------------------------

type FanLine = { t: number | null; text: string };
type FanLyrics = {
  trackId: string;
  lines: FanLine[];
  plain: string;
  format: string;
  provider: string;
  synced: boolean;
  fetchedAt: number;
};

interface FanWin extends Window {
  __linerFanState?: {
    status: string;
    track: { id: string; title: string; artist: string; album?: string; coverUrl?: string; durationMs: number } | null;
    positionMs: number;
    durationMs: number;
    updatedAt: number;
  };
  __linerFanLyrics?: Map<string, FanLyrics>;
  /** raw SSE bodies sniffed by the shim — converted into FanLyrics here */
  __linerFanLyricsRaw?: Map<string, { trackId: string; body: string }>;
  __linerFanDiscord?: {
    connect: (token: string) => void;
    disconnect: () => void;
    status: () => { connected: boolean; username?: string; connecting?: boolean; error?: string | null };
  };
}

const w = window as unknown as FanWin;
const doc = document;

function lsGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function lsSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* full/private mode — features just don't persist */
  }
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

function svgIcon(paths: string, extra = ""): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  if (extra) svg.setAttribute("class", extra);
  svg.style.width = "20px";
  svg.style.height = "20px";
  for (const p of paths.split("|")) {
    const path = doc.createElementNS(ns, "path");
    path.setAttribute("d", p);
    svg.appendChild(path);
  }
  return svg;
}

const ICON_TRANSLATE =
  "M4 5h7|M9 3v2c0 4.4-2.7 7.5-6 8.5|M6 5c0 4 2.5 7 7 8.5|M13 21l4.5-11L22 21|M14.8 17h5.4";
const ICON_STYLES =
  "M12 3a9 9 0 1 0 0 18h1.5a2 2 0 0 0 0-4H13a1.5 1.5 0 0 1 0-3h4a4 4 0 0 0 4-4c0-4-4-7-9-7z|M7.5 10.5h.01|M10 7h.01|M14.5 7.5h.01";

const FAN_CSS = `
.lf-tooltip{position:fixed;z-index:2147483400;background:#1c1c22;color:#e8e8ea;font-size:11.5px;font-weight:600;padding:5px 9px;border-radius:8px;pointer-events:none;font-family:Montserrat,Inter,system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.35);white-space:nowrap}
.lf-backdrop{position:fixed;inset:0;z-index:2147483100;background:rgba(4,4,6,.6);backdrop-filter:blur(6px);font-family:Montserrat,Inter,system-ui,sans-serif}
.lf-panel{position:fixed;z-index:2147483200;background:#121216;color:#e8e8ea;border:1px solid rgba(255,255,255,.1);border-radius:16px;box-shadow:0 24px 80px rgba(0,0,0,.6);font-family:Montserrat,Inter,system-ui,sans-serif;overflow:hidden;display:flex;flex-direction:column}
.lf-panel h2{margin:0;font-size:15.5px;font-weight:700}
.lf-panel .lf-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px 10px;border-bottom:1px solid rgba(255,255,255,.08)}
.lf-panel .lf-close{all:unset;cursor:pointer;color:#8a8a92;font-size:18px;line-height:1;padding:2px 6px;border-radius:8px}
.lf-panel .lf-close:hover{color:#fff;background:rgba(255,255,255,.08)}
.lf-panel .lf-body{overflow:auto;padding:12px 16px 16px;font-size:13px;line-height:1.55}
.lf-badge{display:inline-flex;align-items:center;font-size:10px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;border-radius:6px;padding:2px 7px;margin-right:8px}
.lf-badge.added{background:rgba(63,174,90,.16);color:#6fd88a}
.lf-badge.fixed{background:rgba(74,144,226,.16);color:#7db4ee}
.lf-badge.changed{background:rgba(224,140,63,.16);color:#e8a968}
.lf-release{margin:0 0 14px}
.lf-release .lf-ver{font-size:14.5px;font-weight:700;color:#fff}
.lf-release .lf-date{font-size:11px;color:#8a8a92;margin-left:8px}
.lf-release .lf-title{font-size:12.5px;color:#cfcfd4;margin:2px 0 8px}
.lf-entry{display:flex;align-items:baseline;margin:0 0 7px;color:#c4c4ca}
select.lf-input,input.lf-input{background:#1b1b21;color:#e8e8ea;border:1px solid rgba(255,255,255,.14);border-radius:9px;padding:7px 9px;font-size:12.5px;font-family:inherit;outline:none}
select.lf-input:focus,input.lf-input:focus{border-color:rgba(190,255,170,.5)}
.lf-btn{all:unset;cursor:pointer;background:rgba(190,255,170,.16);border:1px solid rgba(190,255,170,.45);color:#d6ffbc;font-size:12.5px;font-weight:700;border-radius:9px;padding:7px 14px;text-align:center}
.lf-btn:hover{background:rgba(190,255,170,.26)}
.lf-btn.ghost{background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.16);color:#e8e8ea;font-weight:600}
.lf-status{font-size:11.5px;color:#8a8a92}
.lf-status.ok{color:#8fe36b}.lf-status.err{color:#ff8080}
/* fullscreen top-right corner: the AI Translate pill — beside Liner Sync
 * while that pill is mounted, alone in the corner otherwise */
.lf-corner{position:absolute;top:6px;right:6px;z-index:30;pointer-events:none;transition:left .18s ease,top .18s ease}
.lf-glass{pointer-events:auto;display:flex;align-items:center;border-radius:11px;background:rgba(0,0,0,.45);backdrop-filter:blur(2px);-webkit-backdrop-filter:blur(2px);padding:3px 5px;color:#fff;box-shadow:0 2px 10px rgba(0,0,0,.25)}
.lf-chip{display:flex;align-items:center;gap:6px;height:26px;padding:0 8px;border:0;border-radius:9px;background:transparent;color:rgba(255,255,255,.8);font:500 12px/1 Montserrat,Inter,system-ui,sans-serif;cursor:pointer;white-space:nowrap;transition:background-color .15s,color .15s,transform .1s}
.lf-chip:hover{background:rgba(255,255,255,.1);color:#fff}
.lf-chip:active{transform:scale(.96)}
`;

// ---------------------------------------------------------------------------
// playback position — capture-phase media listeners (any <audio> element)
// ---------------------------------------------------------------------------

const pos = { t: 0, dur: 0, playing: false };

function mediaOf(e: Event): HTMLMediaElement | null {
  const target = e.target as HTMLMediaElement | null;
  return target && typeof (target as HTMLMediaElement).currentTime === "number"
    ? (target as HTMLMediaElement)
    : null;
}
doc.addEventListener("timeupdate", (e) => {
  const m = mediaOf(e);
  if (m) {
    pos.t = m.currentTime;
    pos.dur = m.duration || 0;
  }
}, true);
doc.addEventListener("play", () => { pos.playing = true; }, true);
doc.addEventListener("pause", () => { pos.playing = false; }, true);
doc.addEventListener("seeked", (e) => {
  const m = mediaOf(e);
  if (m) pos.t = m.currentTime;
}, true);

function currentPositionSec(): number {
  if (pos.dur > 0 || pos.t > 0) return pos.t;
  return w.__linerFanState ? w.__linerFanState.positionMs / 1000 : 0;
}

// ---------------------------------------------------------------------------
// lyrics parsing (LRC + TTML + plain)
// ---------------------------------------------------------------------------

const LRC_TS = /\[(\d{1,2}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const META_TAG = /^\[[a-z#]+:[^\]]*\]$/i;

function parseLrc(content: string): FanLine[] {
  const out: FanLine[] = [];
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || META_TAG.test(line)) continue;
    LRC_TS.lastIndex = 0;
    const stamps: number[] = [];
    let m: RegExpExecArray | null;
    let rest = line;
    while ((m = LRC_TS.exec(line))) {
      const frac = m[3] ? Number(`0.${m[3]}`) : 0;
      stamps.push(Number(m[1]) * 60 + Number(m[2]) + frac);
      rest = line.slice(LRC_TS.lastIndex);
    }
    const text = rest.trim();
    if (!stamps.length) continue;
    if (!text || /^♪+$/.test(text)) continue;
    for (const t of stamps) out.push({ t, text });
  }
  out.sort((a, b) => (a.t ?? 0) - (b.t ?? 0));
  return out;
}

function parseTtml(content: string): FanLine[] {
  const out: FanLine[] = [];
  const pRe = /<p\b[^>]*?begin="([^"]+)"[^>]*?>([\s\S]*?)<\/p>/gi;
  let m: RegExpExecArray | null;
  while ((m = pRe.exec(content))) {
    const begin = m[1];
    const text = m[2]
      .replace(/<[^>]+>/g, " ")
      .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
      .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
      .replace(/\s+/g, " ")
      .trim();
    const parts = begin.split(":");
    let t: number;
    if (parts.length === 3) t = Number(parts[0]) * 3600 + Number(parts[1]) * 60 + parseFloat(parts[2]);
    else if (parts.length === 2) t = Number(parts[0]) * 60 + parseFloat(parts[1]);
    else t = parseFloat(begin);
    if (!text || Number.isNaN(t)) continue;
    out.push({ t, text });
  }
  out.sort((a, b) => (a.t ?? 0) - (b.t ?? 0));
  return out;
}

function parseLyrics(format: string, content: string): FanLine[] {
  const fmt = (format || "").toLowerCase();
  if (fmt.includes("ttml") || /<p\b[^>]*begin=/i.test(content)) return parseTtml(content);
  const lrc = parseLrc(content);
  if (lrc.length >= 2) return lrc;
  return content
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s && !META_TAG.test(s) && !/^♪+$/.test(s))
    .map((s) => ({ t: null as number | null, text: s }));
}

/** Fetch + register lyrics for a track via the relay's own provider pool. */
async function fetchLyrics(trackId: string, hint?: { title?: string; artist?: string; durationMs?: number }): Promise<FanLyrics | null> {
  const params = new URLSearchParams();
  if (hint?.title) params.set("title", hint.title);
  if (hint?.artist) params.set("artist", hint.artist);
  if (hint?.durationMs) params.set("durationMs", String(hint.durationMs));
  try {
    const res = await fetch(`/v1/tracks/${encodeURIComponent(trackId)}/lyrics?${params.toString()}`);
    if (!res.ok) return null;
    const text = await res.text();
    return ingestLyricsSse(trackId, text);
  } catch {
    return null;
  }
}

/** Parse the relay's SSE body (also used by the shim's network sniffer). */
function ingestLyricsSse(trackId: string, body: string): FanLyrics | null {
  let best: FanLyrics | null = null;
  for (const chunk of body.split(/\n\n/)) {
    const line = chunk.split(/\n/).find((l) => l.startsWith("data: "));
    if (!line) continue;
    try {
      const payload = JSON.parse(line.slice(6)) as {
        type?: string; status?: string;
        candidate?: { lyrics?: { format?: string; content?: string }; provider?: string };
      };
      const c = payload.candidate;
      if (payload.type === "provider" && payload.status === "found" && c?.lyrics?.content) {
        const lines = parseLyrics(c.lyrics.format ?? "", c.lyrics.content);
        if (lines.length && !best) {
          best = {
            trackId,
            lines,
            plain: c.lyrics.content,
            format: c.lyrics.format ?? "plain",
            provider: c.provider ?? "unknown",
            synced: lines.some((l) => l.t != null),
            fetchedAt: Date.now(),
          };
        }
      }
    } catch {
      /* malformed event — skip */
    }
  }
  if (best) registerLyrics(best);
  return best;
}

function registerLyrics(fan: FanLyrics): void {
  if (!w.__linerFanLyrics) w.__linerFanLyrics = new Map();
  w.__linerFanLyrics.set(fan.trackId, fan);
  doc.dispatchEvent(new CustomEvent("liner-web-lyrics", { detail: fan.trackId }));
}

// ---------------------------------------------------------------------------
// shared modal layer
// ---------------------------------------------------------------------------
let backdrop: HTMLDivElement | null = null;
let activePanel: HTMLElement | null = null;

function openLayer(panel: HTMLElement): void {
  closeLayer();
  backdrop = el("div", { class: "lf-backdrop" });
  backdrop.addEventListener("click", closeLayer);
  doc.body.appendChild(backdrop);
  activePanel = panel;
  (panel.querySelector(".lf-close") as HTMLElement | null)?.addEventListener("click", closeLayer);
  doc.body.appendChild(panel);
}

function closeLayer(): void {
  backdrop?.remove();
  activePanel?.remove();
  backdrop = null;
  activePanel = null;
}

// ---------------------------------------------------------------------------
// 2) AI translate
// ---------------------------------------------------------------------------

const LANGS: { code: string; label: string }[] = [
  { code: "en", label: "English" },
  { code: "es", label: "Spanish" },
  { code: "fr", label: "French" },
  { code: "de", label: "German" },
  { code: "pt", label: "Portuguese" },
  { code: "it", label: "Italian" },
  { code: "ru", label: "Russian" },
  { code: "ja", label: "Japanese" },
  { code: "ko", label: "Korean" },
  { code: "zh-CN", label: "Chinese (Simplified)" },
  { code: "tr", label: "Turkish" },
  { code: "ar", label: "Arabic" },
  { code: "hi", label: "Hindi" },
  { code: "id", label: "Indonesian" },
  { code: "vi", label: "Vietnamese" },
  { code: "pl", label: "Polish" },
];
const TR_LANG_KEY = "liner_web_translate_lang";
const TR_PROVIDER_KEY = "liner_web_translate_provider";
const trCacheKey = (trackId: string, lang: string, provider: string) =>
  `liner_web_tr_${provider}_${lang}_${trackId}`;

async function translateWithLiner(lines: string[], targetLang: string): Promise<string[]> {
  const res = await fetch("/api/ai-translate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ lines, targetLang }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) {
    let detail = "";
    try {
      detail = String(((await res.json()) as { error?: string }).error ?? "");
    } catch { /* keep empty */ }
    throw new Error(`Liner AI HTTP ${res.status}${detail ? ` — ${detail}` : ""}`);
  }
  const data = (await res.json()) as { lines?: unknown };
  if (!Array.isArray(data.lines) || !data.lines.every((l) => typeof l === "string") || data.lines.length !== lines.length) {
    throw new Error("Unexpected Liner AI response");
  }
  return data.lines as string[];
}

async function translateWithGoogle(lines: string[], targetLang: string): Promise<string[]> {
  const out: string[] = new Array(lines.length).fill("");
  let index = 0;
  const workers = Array.from({ length: Math.min(4, lines.length) }, async () => {
    while (index < lines.length) {
      const i = index++;
      try {
        const url =
          `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(lines[i])}`;
        const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
        const data = (await res.json()) as unknown;
        if (Array.isArray(data) && Array.isArray(data[0])) {
          out[i] = (data[0] as unknown[])
            .map((part) => (Array.isArray(part) ? String(part[0] ?? "") : ""))
            .join("")
            .trim();
        }
      } catch {
        /* leave empty — the UI keeps the original line */
      }
    }
  });
  await Promise.all(workers);
  if (out.every((l) => !l)) throw new Error("Google Translate is unreachable");
  return out;
}

function currentTrackId(): string | null {
  return w.__linerFanState?.track?.id ?? null;
}

function currentLyrics(): FanLyrics | null {
  const id = currentTrackId();
  if (!id) return null;
  return w.__linerFanLyrics?.get(id) ?? null;
}

// keep the lyrics registry warm: pull from the shim sniffer, else the relay
doc.addEventListener("liner-web-state", () => {
  const id = currentTrackId();
  if (!id || w.__linerFanLyrics?.has(id)) return;
  const st = w.__linerFanState!;
  void fetchLyrics(id, {
    title: st.track?.title,
    artist: st.track?.artist,
    durationMs: st.track?.durationMs || st.durationMs || undefined,
  });
});

let translatePanel: HTMLElement | null = null;
let translateState: { fan: FanLyrics; lang: string; provider: string; lines: string[] } | null = null;
let translateBusy = false;
let translateError: string | null = null;
let userScrolledAt = 0;

function renderTranslatePanel(): void {
  if (!translatePanel) return;
  const body = translatePanel.querySelector(".lf-tr-body") as HTMLElement | null;
  if (!body) return;
  const st = w.__linerFanState;
  body.textContent = "";
  body.appendChild(el("div", { class: "lf-status", style: "margin-bottom:10px" },
    st?.track ? `${st.track.title} — ${st.track.artist}` : "Play a track to translate its lyrics"));
  if (!currentLyrics()) {
    body.appendChild(el("div", { class: "lf-status", text: "Waiting for lyrics…" }));
    return;
  }
  if (translateError) {
    body.appendChild(el("div", { class: "lf-status err", text: translateError }));
  }
  if (translateBusy) {
    body.appendChild(el("div", { class: "lf-status", text: "Translating…" }));
    return;
  }
  if (!translateState) {
    body.appendChild(el("div", { class: "lf-status", text: "Pick a language and press Translate." }));
    return;
  }
  const fan = translateState.fan;
  fan.lines.forEach((line, i) => {
    const translated = translateState!.lines[i] ?? "";
    body.appendChild(el("div", { class: "lf-tr-line", "data-i": String(i),
      style: "margin:0 0 10px" },
      el("div", { style: "font-size:11px;color:#8a8a92", text: line.text }),
      el("div", { style: "font-size:13.5px;color:#e8e8ea", text: translated || "…" })));
  });
  syncTranslateScroll(true);
}

function syncTranslateScroll(force: boolean): void {
  if (!translatePanel || !translateState || translateBusy) return;
  if (!force && Date.now() - userScrolledAt < 4000) return;
  const now = currentPositionSec();
  const lines = translateState.fan.lines;
  let active = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].t != null && (lines[i].t as number) <= now + 0.35) active = i;
  }
  const body = translatePanel.querySelector(".lf-tr-body") as HTMLElement | null;
  if (!body) return;
  const items = body.querySelectorAll(".lf-tr-line");
  items.forEach((node, i) => {
    (node as HTMLElement).style.color = i === active ? "#d6ffbc" : "";
  });
  if (active >= 0 && items[active]) {
    const target = items[active] as HTMLElement;
    const view = body.getBoundingClientRect();
    const rect = target.getBoundingClientRect();
    if (rect.top < view.top + 24 || rect.bottom > view.bottom - 24) {
      body.scrollTop += rect.top - view.top - view.height / 2 + rect.height;
    }
  }
}

function openTranslate(): void {
  const panel = el("div", {
    class: "lf-panel",
    style: "width:min(430px,92vw);max-height:min(70vh,620px);left:50%;top:50%;transform:translate(-50%,-50%)",
  },
    el("div", { class: "lf-head" },
      el("div", {},
        el("h2", { text: "AI Translate" }),
        el("div", { class: "lf-status", text: "Translated lyrics, synced to the song" })),
      el("button", { class: "lf-close", text: "✕" })),
    el("div", { style: "display:flex;gap:8px;align-items:center;padding:10px 16px 0" },
      (function langSelect() {
        const sel = el("select", { class: "lf-input", style: "flex:1" },
          LANGS.map((l) => el("option", { value: l.code, text: l.label })));
        sel.value = lsGet(TR_LANG_KEY) || "en";
        sel.addEventListener("change", () => {
          lsSet(TR_LANG_KEY, sel.value);
          translateState = null;
          translateError = null;
          renderTranslatePanel();
        });
        return sel;
      })(),
      (function providerSelect() {
        const sel = el("select", { class: "lf-input", style: "width:auto" },
          el("option", { value: "liner", text: "Liner AI" }),
          el("option", { value: "google", text: "Google" }));
        sel.value = lsGet(TR_PROVIDER_KEY) || "liner";
        sel.addEventListener("change", () => {
          lsSet(TR_PROVIDER_KEY, sel.value);
          translateState = null;
          translateError = null;
          renderTranslatePanel();
        });
        return sel;
      })(),
      el("button", { class: "lf-btn", text: "Translate" })),
    el("div", { class: "lf-body lf-tr-body", style: "flex:1" }));
  (panel.querySelector(".lf-btn") as HTMLElement).addEventListener("click", async () => {
    if (translateBusy) return;
    const fan = currentLyrics();
    if (!fan) return;
    const lang = (panel.querySelector("select.lf-input") as HTMLSelectElement).value;
    const provider = (panel.querySelectorAll("select.lf-input")[1] as HTMLSelectElement).value;
    const cacheKey = trCacheKey(fan.trackId, lang, provider);
    const cached = lsGet(cacheKey);
    if (cached) {
      try {
        translateState = { fan, lang, provider, lines: JSON.parse(cached) as string[] };
        translateError = null;
        renderTranslatePanel();
        return;
      } catch { /* refetch */ }
    }
    translateBusy = true;
    translateError = null;
    renderTranslatePanel();
    const texts = fan.lines.map((l) => l.text);
    try {
      const lines = provider === "google"
        ? await translateWithGoogle(texts, lang)
        : await translateWithLiner(texts, lang);
      translateState = { fan, lang, provider, lines };
      lsSet(cacheKey, JSON.stringify(lines));
    } catch (err) {
      translateError = err instanceof Error ? err.message : String(err);
    } finally {
      translateBusy = false;
      renderTranslatePanel();
    }
  });
  panel.addEventListener("scroll", () => { userScrolledAt = Date.now(); }, true);
  translatePanel = panel;
  openLayer(panel);
  renderTranslatePanel();
}


// ---------------------------------------------------------------------------
// native injections — the beta's own surfaces, beta's own styling
// (the changelog sidebar button lives in the app itself now — the fan layer
// used to inject a second one and the rail showed the changelog twice)
// ---------------------------------------------------------------------------

/** The fullscreen player's top-center lyrics-offset pill container. */
function offsetPillContainer(): HTMLElement | null {
  for (const d of doc.querySelectorAll("div")) {
    const cls = typeof d.className === "string" ? d.className : "";
    if (
      cls.includes("absolute") && cls.includes("top-1.5") &&
      cls.includes("left-1/2") && cls.includes("pointer-events-none") &&
      (d.textContent ?? "").includes("s")
    ) return d;
  }
  return null;
}

/** One glass chip (icon + label) in the notch style. */
function notchChip(label: string, icon: string, onClick: () => void): HTMLButtonElement {
  const chip = el("button", {
    type: "button",
    class: "lf-chip",
    "aria-label": label,
    title: label,
    "data-no-window-drag": "",
  });
  const glyph = svgIcon(icon);
  glyph.style.width = "15px";
  glyph.style.height = "15px";
  chip.appendChild(glyph);
  chip.appendChild(doc.createTextNode(label));
  chip.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    onClick();
  });
  return chip;
}

/** The beta's Liner Sync pill — the rounded-control chip the sync engine
 * mounts in the fullscreen top-right notch (small Liner logo + the name)
 * while the loaded lyrics carry no timing. The class signature is from the
 * beta bundle itself: the notch's search input is h-[32px]/rounded-[9px],
 * so this 26px rounded-control chip with the no-drag marker is unambiguous. */
function findLinerSyncPill(): HTMLElement | null {
  for (const btn of doc.querySelectorAll("button")) {
    if (btn.getAttribute("data-no-window-drag") !== "true") continue;
    const cls = typeof btn.className === "string" ? btn.className : "";
    if (!cls.includes("h-[26px]") || !cls.includes("rounded-control")) continue;
    const rect = btn.getBoundingClientRect();
    if (rect.height > 0 && rect.top >= 0 && rect.top < 120) return btn;
  }
  return null;
}

/** Keep the AI Translate pill in step with the Liner Sync pill: beside it
 * (left of the notch, same row) while it is mounted; back to the plain
 * corner (its place) when it is gone — syllable-synced lyrics hide Liner
 * Sync, and that is exactly when the corner belongs to AI Translate alone. */
function positionAiCorner(): void {
  const corner = doc.querySelector('[data-liner-fan="ai-corner"]') as HTMLElement | null;
  if (!corner) return;
  const pill = findLinerSyncPill();
  if (pill) {
    const pr = pill.getBoundingClientRect();
    const width = corner.offsetWidth || 130;
    const height = corner.offsetHeight || 32;
    corner.style.right = "auto";
    corner.style.left = `${Math.max(6, Math.round(pr.left - width - 10))}px`;
    corner.style.top = `${Math.max(2, Math.round(pr.top + (pr.height - height) / 2))}px`;
    return;
  }
  corner.style.left = "auto";
  corner.style.right = "6px";
  corner.style.top = "6px";
}

/** AI Translate sits in the top-right corner of the fullscreen player, the
 * mirror of the close notch — beside the Liner Sync pill when that is
 * mounted, alone in the corner when it is not (positionAiCorner keeps it
 * in step). The app's own button wins when it is there. */
function injectAiCorner(host: HTMLElement): void {
  if (doc.querySelector('[data-liner-fan="ai-corner"]')) return;
  host.appendChild(
    el("div", { "data-liner-fan": "ai-corner", class: "lf-corner" },
      el("div", { class: "lf-glass" }, notchChip("AI Translate", ICON_TRANSLATE, openTranslate))),
  );
}

function injectNotchTools(): void {
  const top = offsetPillContainer();
  if (!top?.parentElement) return;
  injectAiCorner(top.parentElement);
  positionAiCorner();
}

// ---------------------------------------------------------------------------
// lyrics + translate panel tick (consume shim-sniffed lyrics, keep the
// translate panel in step with the song)
// ---------------------------------------------------------------------------

setInterval(() => {
  // consume shim-sniffed lyrics (raw SSE bodies) into the parsed registry
  const raw = w.__linerFanLyricsRaw;
  if (raw) {
    for (const [id, entry] of raw) {
      if (!w.__linerFanLyrics?.has(id)) ingestLyricsSse(entry.trackId, entry.body);
    }
  }
  // the Liner Sync pill mounts/unmounts with the lyrics state — keep the
  // AI Translate chip glued beside it (or alone in the corner) even when
  // no mutation fires
  try { positionAiCorner(); } catch { /* best-effort */ }
  if (translatePanel && activePanel === translatePanel) syncTranslateScroll(false);
}, 500);

// new lyrics for the current track → refresh the translate panel
doc.addEventListener("liner-web-lyrics", (e) => {
  const id = (e as CustomEvent<string>).detail;
  if (translatePanel && activePanel === translatePanel && currentTrackId() === id) renderTranslatePanel();
});

// ---------------------------------------------------------------------------
// boot
// ---------------------------------------------------------------------------

let scanScheduled = false;

function scanDom(): void {
  scanScheduled = false;
  try {
    injectNotchTools();
    positionAiCorner();
  } catch {
    /* injection is best-effort */
  }
}

function scheduleScan(): void {
  if (scanScheduled) return;
  scanScheduled = true;
  setTimeout(scanDom, 200);
}

function boot(): void {
  doc.head.appendChild(el("style", { id: "liner-fan-css", text: FAN_CSS }));
  scanDom();
  new MutationObserver(scheduleScan).observe(doc.body, { childList: true, subtree: true });
  window.addEventListener("resize", scheduleScan);
  window.addEventListener("scroll", scheduleScan, true);
  // fresh lyrics for the current track as soon as the app reports one
  setTimeout(() => {
    doc.dispatchEvent(new CustomEvent("liner-web-state"));
  }, 3000);
  // a theme picked in an older build dies here — the app's original canvas
  // is the only fullscreen lyrics from now on
  try { localStorage.removeItem("liner_web_lyric_style"); } catch { /* private mode */ }
}

if (doc.readyState === "loading") {
  doc.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
