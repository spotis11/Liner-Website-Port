/*
 * Liner Wrapped for the web port — fan-layer port of the official feature
 * (tryliner/desktop v2.3.0: src/features/wrapped + packages/wrapped).
 *
 * Nothing in the renderer is replaced: the entry card is injected at the
 * front of Home's mixes row (where official Liner leads with it), and the
 * story overlay mounts the official vendored story engine
 * (public/liner/wrapped-engine.js, see scripts/build_wrapped_engine.py)
 * in a shadow root with a fan-side track loader:
 *   report  ← GET /v1/me/wrapped (upstream relay, or the website-mode
 *             endpoint in src/app/v1/[[...path]]/route.ts)
 *   audio   ← POST /v1/tracks/:id/playback (R2 url) through /api/media
 *   lyrics  ← GET /v1/tracks/:id/lyrics (TTML lines for chorus detection)
 *   analyse ← vendored packages/wrapped analyze.js on the main thread
 *
 * The story pauses the app's #liner-audio element while open and resumes
 * it on close, like the official overlay.
 */

const doc = document;
const SESSION_KEY = "liner_auth_session";
const ENTRY_ATTR = "data-liner-wrapped-entry";

const MARK_PATH =
  "M4 0C1.79086 0 0 1.79086 0 4V27.2081C0 30.2751 3.30951 32.201 5.97608 30.6859L13.9629 26.1478" +
  "C16.6295 24.6327 19.939 26.5587 19.939 29.6256V31C19.939 33.2091 21.7298 35 23.939 35H41" +
  "C43.2091 35 45 33.2091 45 31V27.5586C45 25.3494 43.2091 23.5586 41 23.5586H35.2783" +
  "C33.0691 23.5586 31.2783 21.7677 31.2783 19.5586V10.0519C31.2783 6.98497 27.9688 5.05899 25.3022 6.57411" +
  "L17.3153 11.1121C14.6488 12.6273 11.3393 10.7013 11.3393 7.63433V4C11.3393 1.79086 9.54843 0 7.33929 0H4Z";

const FAN = [
  { x: 0, y: 0, rotate: 0, side: 128 },
  { x: -37, y: 7, rotate: -7.5, side: 114 },
  { x: 37, y: 7, rotate: 7.5, side: 114 },
  { x: -68, y: 24, rotate: -15, side: 101 },
  { x: 68, y: 24, rotate: 15, side: 101 },
];
const FAN_SPREAD = 1.14;

const WRAPPED_CSS = `
.lf-wrapped-entry{width:378px;flex:none;cursor:pointer;background:transparent;border:0;padding:0;text-align:left;user-select:none}
.lf-wrapped-card{position:relative;display:block;height:175px;overflow:hidden;border-radius:14px;background:#0f0f0f;color:#fff;isolation:isolate}
.lf-wrapped-cardbg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.55;filter:blur(2px) saturate(1.2)}
.lf-wrapped-shade{position:absolute;inset:0;background:linear-gradient(100deg,rgba(10,10,10,.88) 30%,rgba(10,10,10,.35) 70%,rgba(10,10,10,.55))}
.lf-wrapped-top{position:absolute;left:14px;right:14px;top:14px;z-index:10;display:flex;align-items:center;gap:8px;font:771 14px/1 "Roboto Flex",Inter,sans-serif;letter-spacing:.01em}
.lf-wrapped-top svg{width:22px;height:17px;fill:#fff;flex:none}
.lf-wrapped-year{position:absolute;left:14px;bottom:14px;z-index:10;display:flex;flex-direction:column;font:771 36px/0.85 "Roboto Flex",Inter,sans-serif;letter-spacing:-0.01em;text-transform:uppercase}
.lf-wrapped-year .yr{color:#5eead4}
.lf-wrapped-cov{position:absolute;border-radius:13px;padding:3px;background:#141414;transition:transform .6s cubic-bezier(.22,1,.36,1);will-change:transform}
.lf-wrapped-cov img{display:block;width:100%;height:100%;object-fit:cover;border-radius:10px}
.lf-wrapped-cap{margin-top:8px;display:flex;flex-direction:column;gap:1px}
.lf-wrapped-cap .t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:500 13px/1.3 Inter,sans-serif;color:var(--text-primary,#fff)}
.lf-wrapped-cap .s{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:400 12px/1.3 Inter,sans-serif;color:var(--text-tertiary,rgba(255,255,255,.55))}
.lf-wrapped-overlay{position:fixed;inset:0;z-index:9990;background:rgba(0,0,0,.45);overflow:hidden}
.lf-wrapped-host{position:absolute;inset:0}
`;

// ---------------------------------------------------------------------------
// report types (subset of the upstream payload the story engine consumes)
// ---------------------------------------------------------------------------

interface WrappedTrackRef {
  id: string;
  title: string;
  artists?: Array<{ name?: string } | string>;
  cover?: { url?: string | string[] } | null;
  durationMs?: number | null;
}

interface WrappedReport {
  available?: boolean;
  year?: number;
  tracks?: Array<{ track: WrappedTrackRef; plays: number }>;
  [key: string]: unknown;
}

interface WrappedEngine {
  CSS: string;
  MARKUP: string;
  FONTS: Record<string, string>;
  createStory: (opts: Record<string, unknown>) => () => void;
}

interface WrappedAnalyze {
  analyse: (signal: Float32Array, lines?: Array<{ start: number; end: number; text: string }>) => Record<string, unknown>;
  RATE: number;
}

interface WrappedWindow extends Window {
  __linerWrappedEngine?: WrappedEngine;
  __linerWrappedAnalyze?: WrappedAnalyze;
}

const w = window as unknown as WrappedWindow;

function sessionToken(): string | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { accessToken?: unknown; user?: { id?: unknown; username?: unknown } };
    return typeof parsed?.accessToken === "string" && parsed.accessToken ? parsed.accessToken : null;
  } catch {
    return null;
  }
}

function sessionIdentity(): string {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return "";
    const parsed = JSON.parse(raw) as { user?: { id?: unknown; username?: unknown } };
    const id = parsed?.user?.id;
    const name = parsed?.user?.username;
    return typeof id === "string" && id ? id : typeof name === "string" ? name : "";
  } catch {
    return "";
  }
}

let reportCache: { identity: string; report: WrappedReport | null } | null = null;
let reportInflight: Promise<WrappedReport | null> | null = null;

async function fetchReport(): Promise<WrappedReport | null> {
  const token = sessionToken();
  if (!token) return null;
  const identity = sessionIdentity();
  if (reportCache && reportCache.identity === identity) return reportCache.report;
  if (reportInflight) return reportInflight;
  reportInflight = (async () => {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
      const res = await fetch(`/v1/me/wrapped?timeZone=${encodeURIComponent(tz)}`, {
        headers: { authorization: `Bearer ${token}` },
      });
      if (!res.ok) return null;
      const data = (await res.json()) as WrappedReport;
      if (!data || data.available !== true || !Array.isArray(data.tracks) || data.tracks.length === 0) {
        return null;
      }
      reportCache = { identity, report: data };
      return data;
    } catch {
      return null;
    } finally {
      reportInflight = null;
    }
  })();
  return reportInflight;
}

function coverUrlOf(track: WrappedTrackRef | undefined): string | null {
  const url = track?.cover?.url;
  if (typeof url === "string" && url) return url;
  if (Array.isArray(url)) return url.find((u) => typeof u === "string" && u) ?? null;
  return null;
}

// ---------------------------------------------------------------------------
// entry card
// ---------------------------------------------------------------------------

function buildEntryCard(report: WrappedReport): HTMLElement {
  const covers = (report.tracks ?? [])
    .map((entry) => coverUrlOf(entry.track))
    .filter((u): u is string => Boolean(u))
    .slice(0, FAN.length);

  const btn = doc.createElement("button");
  btn.type = "button";
  btn.className = "lf-wrapped-entry";
  btn.setAttribute(ENTRY_ATTR, "");
  btn.setAttribute("aria-label", `Liner Wrapped, ${report.year ?? ""}`);

  const card = doc.createElement("span");
  card.className = "lf-wrapped-card";
  if (covers[0]) {
    const bg = doc.createElement("img");
    bg.className = "lf-wrapped-cardbg";
    bg.src = covers[0];
    bg.alt = "";
    card.appendChild(bg);
  }
  const shade = doc.createElement("span");
  shade.className = "lf-wrapped-shade";
  card.appendChild(shade);

  covers.forEach((src, index) => {
    const { x, y, rotate, side } = FAN[index];
    const wrap = doc.createElement("span");
    wrap.className = "lf-wrapped-cov";
    wrap.style.width = `${side + 6}px`;
    wrap.style.height = `${side + 6}px`;
    wrap.style.right = `${103 - side / 2 - 3}px`;
    wrap.style.top = `${123 - side / 2 - 3}px`;
    wrap.style.zIndex = String(FAN.length - index);
    wrap.style.transform = `translate(${x}px, ${y}px) rotate(${rotate}deg)`;
    wrap.dataset.fanX = String(x);
    wrap.dataset.fanY = String(y);
    wrap.dataset.fanR = String(rotate);
    const img = doc.createElement("img");
    img.src = src;
    img.alt = "";
    wrap.appendChild(img);
    card.appendChild(wrap);
  });

  const top = doc.createElement("span");
  top.className = "lf-wrapped-top";
  const ns = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 45 35");
  svg.setAttribute("aria-hidden", "true");
  const path = doc.createElementNS(ns, "path");
  path.setAttribute("d", MARK_PATH);
  svg.appendChild(path);
  top.appendChild(svg);
  top.appendChild(doc.createTextNode("Liner Wrapped"));
  card.appendChild(top);

  const yearBox = doc.createElement("span");
  yearBox.className = "lf-wrapped-year";
  const word = doc.createElement("span");
  word.textContent = "Wrapped";
  const yr = doc.createElement("span");
  yr.className = "yr";
  yr.textContent = String(report.year ?? "");
  yearBox.appendChild(word);
  yearBox.appendChild(yr);
  card.appendChild(yearBox);
  btn.appendChild(card);

  const cap = doc.createElement("span");
  cap.className = "lf-wrapped-cap";
  const ct = doc.createElement("span");
  ct.className = "t";
  ct.textContent = "Liner Wrapped";
  const cs = doc.createElement("span");
  cs.className = "s";
  cs.textContent = `Your ${report.year ?? ""} in music`;
  cap.appendChild(ct);
  cap.appendChild(cs);
  btn.appendChild(cap);

  btn.addEventListener("mouseenter", () => {
    for (const cov of btn.querySelectorAll<HTMLElement>(".lf-wrapped-cov")) {
      const x = Number(cov.dataset.fanX || 0) * FAN_SPREAD;
      const y = Number(cov.dataset.fanY || 0);
      const r = Number(cov.dataset.fanR || 0) * FAN_SPREAD;
      cov.style.transform = `translate(${x}px, ${y}px) rotate(${r}deg)`;
    }
  });
  btn.addEventListener("mouseleave", () => {
    for (const cov of btn.querySelectorAll<HTMLElement>(".lf-wrapped-cov")) {
      cov.style.transform = `translate(${cov.dataset.fanX || 0}px, ${cov.dataset.fanY || 0}px) rotate(${cov.dataset.fanR || 0}deg)`;
    }
  });
  btn.addEventListener("click", () => {
    void openWrappedStory(report);
  });
  return btn;
}

function onHomeRoute(): boolean {
  const h = location.hash;
  return h === "" || h === "#" || h === "#/" || h === "#/home";
}

function mixesRow(): HTMLElement | null {
  const heading = [...doc.querySelectorAll("h1,h2,h3")].find(
    (el) => (el.textContent ?? "").trim() === "Your Mixes",
  );
  const section = heading?.parentElement?.parentElement;
  if (!section) return null;
  const scroller = [...section.children].find(
    (el) => el !== heading.parentElement,
  ) as HTMLElement | undefined;
  const row = (scroller?.firstElementChild ?? scroller) as HTMLElement | undefined;
  return row ?? null;
}

let currentReport: WrappedReport | null = null;

function applyWrappedEntry(): void {
  const existing = doc.querySelector(`[${ENTRY_ATTR}]`);
  if (!onHomeRoute() || !currentReport) {
    existing?.remove();
    return;
  }
  const row = mixesRow();
  if (!row) return;
  if (existing && existing.parentElement === row && row.firstElementChild === existing) return;
  existing?.remove();
  row.insertAdjacentElement("afterbegin", buildEntryCard(currentReport));
}

// ---------------------------------------------------------------------------
// track loader for the story engine
// ---------------------------------------------------------------------------

function collectTracks(report: WrappedReport): Map<string, WrappedTrackRef> {
  const map = new Map<string, WrappedTrackRef>();
  const walk = (value: unknown): void => {
    if (!value || typeof value !== "object") return;
    const candidate = value as Partial<WrappedTrackRef>;
    if (
      typeof candidate.id === "string" &&
      typeof candidate.title === "string" &&
      Array.isArray(candidate.artists)
    ) {
      map.set(candidate.id, candidate as WrappedTrackRef);
    }
    Object.values(value).forEach(walk);
  };
  walk(report);
  return map;
}

function parseTimeToS(raw: string): number {
  const parts = raw.trim().split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] ?? 0;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

function parseLyricLines(raw: string): Array<{ start: number; end: number; text: string }> {
  const unescaped = raw.replace(/\\"/g, '"').replace(/\\n/g, "\n");
  const lines: Array<{ start: number; end: number; text: string }> = [];
  const ttml = /<p[^>]*\bbegin="([^"]+)"[^>]*(?:\bend="([^"]+)")?[^>]*>([^<]*)</g;
  let match: RegExpExecArray | null;
  while ((match = ttml.exec(unescaped)) !== null) {
    const text = decodeEntities(match[3]).trim();
    if (!text) continue;
    const start = parseTimeToS(match[1]);
    const end = match[2] ? parseTimeToS(match[2]) : start + 4;
    lines.push({ start, end, text });
  }
  if (lines.length > 0) return lines;
  const lrc = /\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)/g;
  while ((match = lrc.exec(unescaped)) !== null) {
    const text = match[3].trim();
    if (!text) continue;
    const start = Number(match[1]) * 60 + Number(match[2]);
    const prev = lines[lines.length - 1];
    if (prev) prev.end = start;
    lines.push({ start, end: start + 4, text });
  }
  return lines;
}

async function fetchLyricLines(trackId: string, token: string): Promise<Array<{ start: number; end: number; text: string }>> {
  try {
    const res = await fetch(`/v1/tracks/${encodeURIComponent(trackId)}/lyrics`, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(6_000),
    });
    if (!res.ok) return [];
    return parseLyricLines(await res.text());
  } catch {
    return [];
  }
}

async function fetchTrackBytes(trackId: string, token: string): Promise<ArrayBuffer> {
  const pres = await fetch(`/v1/tracks/${encodeURIComponent(trackId)}/playback`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(30_000),
  });
  if (!pres.ok) throw new Error(`playback ${pres.status}`);
  const data = (await pres.json().catch(() => null)) as { url?: unknown } | null;
  const url = typeof data?.url === "string" ? data.url : null;
  if (!url) throw new Error("no playback url");
  try {
    const proxied = await fetch(`/api/media?u=${encodeURIComponent(url)}`, {
      signal: AbortSignal.timeout(60_000),
    });
    if (proxied.ok) return await proxied.arrayBuffer();
  } catch {
    /* fall through to the direct url */
  }
  const direct = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!direct.ok) throw new Error(`audio ${direct.status}`);
  return direct.arrayBuffer();
}

async function monoHalfRate(buffer: AudioBuffer): Promise<Float32Array> {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  const signal = new Float32Array(Math.floor(buffer.length / 2));
  for (let i = 0; i < signal.length; i++) {
    if (i % 262144 === 0) await new Promise((next) => setTimeout(next));
    let sum = 0;
    for (const channel of channels) sum += channel[i * 2] + (channel[i * 2 + 1] ?? 0);
    signal[i] = sum / (channels.length * 2);
  }
  return signal;
}

function createFanTrackLoader(report: WrappedReport) {
  const tracks = collectTracks(report);
  return async (trackId: string): Promise<{ bytes: ArrayBuffer; lines: Array<{ start: number; end: number; text: string }>; analyse: (buffer: AudioBuffer) => Promise<Record<string, unknown>> }> => {
    const token = sessionToken();
    if (!token) throw new Error("signed out");
    if (!tracks.has(trackId)) throw new Error("unknown track");
    const linesPromise = fetchLyricLines(trackId, token);
    const bytes = await fetchTrackBytes(trackId, token);
    const lines = await linesPromise;
    return {
      bytes,
      lines,
      analyse: async (buffer: AudioBuffer) => {
        const analyze = w.__linerWrappedAnalyze;
        if (!analyze) return { usable: false, reason: "unavailable", duration: buffer.duration };
        const signal = await monoHalfRate(buffer);
        return analyze.analyse(signal, lines) as Record<string, unknown>;
      },
    };
  };
}

// ---------------------------------------------------------------------------
// story overlay
// ---------------------------------------------------------------------------

function loadClassicScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = doc.querySelector(`script[src="${src}"]`);
    if (existing) {
      resolve();
      return;
    }
    const script = doc.createElement("script");
    script.src = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`failed to load ${src}`));
    doc.head.appendChild(script);
  });
}

let fontsAdded = false;
function addWrappedFonts(engine: WrappedEngine): void {
  if (fontsAdded) return;
  fontsAdded = true;
  try {
    for (const [family, encoded] of Object.entries(engine.FONTS ?? {})) {
      const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
      document.fonts.add(new FontFace(family, bytes, { weight: "100 900" }));
    }
  } catch {
    /* fonts are cosmetic — the story still renders */
  }
}

async function openWrappedStory(report: WrappedReport): Promise<void> {
  try {
    if (!w.__linerWrappedEngine) await loadClassicScript("/liner/wrapped-engine.js");
    if (!w.__linerWrappedAnalyze) await loadClassicScript("/liner/wrapped-analyze.js");
  } catch {
    return;
  }
  const engine = w.__linerWrappedEngine;
  if (!engine) return;
  addWrappedFonts(engine);

  const audio = doc.getElementById("liner-audio") as HTMLAudioElement | null;
  const wasPlaying = Boolean(audio && !audio.paused && !audio.ended);
  if (wasPlaying) audio?.pause();

  const overlay = doc.createElement("div");
  overlay.className = "lf-wrapped-overlay";
  overlay.setAttribute("data-liner-wrapped-overlay", "");
  const host = doc.createElement("div");
  host.className = "lf-wrapped-host";
  overlay.appendChild(host);
  doc.body.appendChild(overlay);

  let destroy: (() => void) | null = null;
  let closed = false;
  const close = (): void => {
    if (closed) return;
    closed = true;
    try {
      destroy?.();
    } catch {
      /* engine teardown is best-effort */
    }
    overlay.remove();
    document.removeEventListener("keydown", onKey, true);
    if (wasPlaying) audio?.play().catch(() => undefined);
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === "Escape") close();
  };
  document.addEventListener("keydown", onKey, true);

  try {
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `<style>${engine.CSS}</style><div class="root">${engine.MARKUP}</div>`;
    const glass = doc.createElement("style");
    glass.textContent = ".root.card{background:transparent}.root.card #ambient{display:none}";
    shadow.appendChild(glass);
    destroy = engine.createStory({
      root: shadow.querySelector(".root"),
      query: new URLSearchParams(),
      report,
      lang: "en",
      close,
      loadTrack: createFanTrackLoader(report),
    });
  } catch {
    close();
  }
}

// ---------------------------------------------------------------------------
// install
// ---------------------------------------------------------------------------

export function installWrapped(): void {
  const style = doc.createElement("style");
  style.setAttribute("data-liner-wrapped-css", "");
  style.textContent = WRAPPED_CSS;
  doc.head.appendChild(style);

  const refresh = (): void => {
    const identity = sessionIdentity();
    if (reportCache && reportCache.identity !== identity) reportCache = null;
    void fetchReport().then((report) => {
      currentReport = report;
      applyWrappedEntry();
    });
  };
  refresh();
  window.addEventListener("auth:changed", refresh);
  window.addEventListener("hashchange", applyWrappedEntry);

  let pending = false;
  new MutationObserver(() => {
    if (pending) return;
    pending = true;
    setTimeout(() => {
      pending = false;
      applyWrappedEntry();
    }, 300);
  }).observe(doc.body, { childList: true, subtree: true });
  setInterval(applyWrappedEntry, 2500);
}
