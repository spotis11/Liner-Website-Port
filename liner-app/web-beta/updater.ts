// ---------------------------------------------------------------------------
// Liner web shell — in-app updater (ColorOS-style staged update flow)
//
// The boot splash is no longer a cosmetic option: it exists ONLY to deliver
// updates. This script ships as the FIRST classic script in index.html, so
// it runs before the shim and the app.
//
//   1. It fetches /liner/version.json (cache: no-store) — a manifest the
//      deploy script writes into the staged bundle on every deployment:
//      { version, build, generatedAt, assets: [{path, bytes}, …] }.
//   2. No manifest (local dev, old deploys) → this script does nothing.
//      Manifest version === this build's baked version → nothing, app starts
//      instantly, no splash ever.
//   3. Mismatch → the update screen appears (ColorOS 17 software-update
//      look): Liner logo hero, "Website version", a glass card with the
//      release notes and a "Download update" button. Nothing is applied
//      until the user presses it.
//   4. Download keeps the splash on screen (progress bar + per-file logs).
//      When the bytes are in, the page does NOT refresh — the splash moves
//      to "Update finished — please let us prepare everything and optimize
//      for a better experience": the downloaded bytes are written into the
//      service worker's shell cache asset by asset (the real apply), then a
//      "Everything is ready — please refresh the page" step hands control
//      back to the user with a Refresh button.
//   5. After the refresh the new version boots and the one-time "update is
//      done" screen shows — the same ColorOS layout ("Ready to listen some
//      music?"), dismissed with "Let's go!". It only ever appears for the
//      version that was just applied.
//
// The client version is injected at shell-build time by build_beta_shell.sh
// (esbuild --define) from the same changelog source the deploy script uses —
// one source of truth, no version drift possible.
// ---------------------------------------------------------------------------

type Manifest = {
  version: string;
  build?: string;
  generatedAt?: string;
  assets?: { path: string; bytes: number }[];
};

type Release = {
  version: string;
  date?: string;
  title?: string;
  entries?: { type?: string; text?: string }[];
};

// Baked by build_beta_shell.sh; guarded with typeof so a build that forgets
// the define degrades to "" instead of throwing a ReferenceError.
declare const __LINER_CLIENT_VERSION__: string;
const CLIENT_VERSION: string =
  typeof __LINER_CLIENT_VERSION__ === "string" ? __LINER_CLIENT_VERSION__ : "";
// content hash of this build's shell scripts (shim + fan-features + updater),
// baked by build_beta_shell.sh — the same value version.json carries (the
// deploy script hashes the staged copies). Two deploys can ship the same
// version number with different code (bugfix rebuilds); the version string
// alone can never see them, which is why the update popup "never worked"
// for same-version deploys.
declare const __LINER_CLIENT_BUILD__: string;
const CLIENT_BUILD: string =
  typeof __LINER_CLIENT_BUILD__ === "string" ? __LINER_CLIENT_BUILD__ : "";

const MANIFEST_URL = "/liner/version.json";
const CHANGELOG_URL = "/liner/fan/changelog.json";
// keep in sync with SHELL_CACHE in public/sw.js — the apply writes the
// downloaded bytes into exactly the cache the service worker serves from
const SHELL_CACHE = "liner-shell-v8";
const APPLIED_KEY = "liner_update_applied";
const ACK_KEY = "liner_whats_new_ack";
// the version this client last RAN — the silent-update detector's baseline
const SEEN_KEY = "liner_client_seen";
const POLL_MS = 5 * 60 * 1000;
const VISIBILITY_MIN_MS = 60 * 1000;
const CONCURRENCY = 2;

const norm = (v: string): string => v.trim().replace(/^[vV]/, "");

/** Segment-wise version compare ("2.5.10" sorts after "2.5.9"). */
function cmpVersions(a: string, b: string): number {
  const pa = a.split(/[.-]/);
  const pb = b.split(/[.-]/);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const xa = pa[i] ?? "0";
    const xb = pb[i] ?? "0";
    const na = Number(xa);
    const nb = Number(xb);
    if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) {
      return na < nb ? -1 : 1;
    }
    if (xa !== xb) return xa < xb ? -1 : 1;
  }
  return 0;
}

/**
 * The shell document is served network-first: after a deploy the very next
 * load already boots the NEW version, whose baked version matches the
 * manifest — so "update available" can never fire for it, and the in-app
 * download flow (the only writer of liner_update_applied) never ran either.
 * Updates therefore applied silently and the ColorOS screens never showed.
 *
 * This detects that silent path: the client last ran something OLDER than
 * what it is running right now — an older VERSION (cmpVersions) or, since
 * same-version rebuilds exist, a different BUILD hash. Returns what landed
 * (null = nothing to greet). Recording happens on every call — the baseline
 * for the next comparison.
 */
function silentUpdateVersion(): {
  version: string;
  reason: "version" | "build";
} | null {
  if (!CLIENT_VERSION) return null;
  let seenRaw: string | null = null;
  try {
    seenRaw = localStorage.getItem(SEEN_KEY);
  } catch {
    return null; // storage unavailable — never nag on a maybe
  }
  // the baseline is {"version","build"} JSON since the build-aware detector;
  // older clients stored a bare version string (no build — rebuilds of that
  // era are invisible to this client, which is fine: version bumps still greet)
  let seenVersion = "";
  let seenBuild = "";
  if (seenRaw) {
    if (seenRaw.trim().startsWith("{")) {
      try {
        const parsed = JSON.parse(seenRaw) as { version?: string; build?: string };
        seenVersion = norm(parsed.version ?? "");
        seenBuild = norm(parsed.build ?? "");
      } catch { /* corrupt JSON — treat as no baseline */ seenRaw = null; }
    } else {
      seenVersion = norm(seenRaw);
    }
  }
  // seed from older traces of the same question (the acked what's-new or the
  // version an in-app download applied) so the first release with this
  // detection still greets clients that visited before it existed
  if (!seenVersion) {
    try {
      seenVersion = norm(localStorage.getItem(ACK_KEY) ?? "");
    } catch { /* ignore */ }
  }
  if (!seenVersion) {
    try {
      const applied = JSON.parse(
        localStorage.getItem(APPLIED_KEY) ?? "null",
      ) as { version?: string } | null;
      seenVersion = norm(applied?.version ?? "");
    } catch { /* ignore */ }
  }
  try {
    localStorage.setItem(
      SEEN_KEY,
      JSON.stringify({ version: CLIENT_VERSION, build: CLIENT_BUILD }),
    );
  } catch { /* private mode */ }
  if (!seenVersion) return null; // first visit — a fresh install is not an update
  if (cmpVersions(CLIENT_VERSION, seenVersion) > 0) {
    return { version: CLIENT_VERSION, reason: "version" };
  }
  // same version, different code — a silent rebuild; only trusted when BOTH
  // sides know their build (legacy baselines carry no build)
  if (
    seenVersion === norm(CLIENT_VERSION) &&
    seenBuild &&
    CLIENT_BUILD &&
    seenBuild !== CLIENT_BUILD
  ) {
    return { version: CLIENT_VERSION, reason: "build" };
  }
  return null;
}
const fmtBytes = (n: number): string =>
  n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

let shownForVersion = ""; // version currently on screen ("" = none)
let dismissedVersion = ""; // version the user deferred this session
let running = false;
let changelogData: Release[] | null = null;

// minimized state: the update screen collapses into a small floating bubble
// (bottom-right) so the user can keep listening while the update downloads.
// The bubble mirrors the live progress and STAYS until the user refreshes —
// even in the ready phase it keeps the update present in the corner.
let minimized = false;
let bubble: HTMLButtonElement | null = null;
let bubbleDot: HTMLElement | null = null;
let bubbleText: HTMLElement | null = null;

// The removed Appearance toggle left a dead persisted key behind — sweep it.
try {
  localStorage.removeItem("liner_boot_splash_v1");
} catch {
  /* storage unavailable — the updater itself never needs it */
}

function sameOriginAsset(path: string): string | null {
  try {
    const url = new URL(path, location.origin);
    if (url.origin !== location.origin) return null;
    if (!url.pathname.startsWith("/liner/") || url.pathname.includes("..")) return null;
    return url.pathname;
  } catch {
    return null;
  }
}

async function fetchManifest(): Promise<Manifest | null> {
  try {
    const res = await fetch(MANIFEST_URL, { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as Manifest;
    return data && typeof data.version === "string" ? data : null;
  } catch {
    return null;
  }
}

async function fetchChangelog(): Promise<Release[]> {
  if (changelogData) return changelogData;
  try {
    const res = await fetch(CHANGELOG_URL, { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as Release[];
      if (Array.isArray(data) && data.length) {
        changelogData = data;
        return data;
      }
    }
  } catch {
    /* the card just renders without notes */
  }
  return [];
}

function releaseFor(data: Release[], version: string): Release | null {
  const want = norm(version);
  return data.find((r) => norm(r.version) === want) ?? null;
}

function updateAvailable(man: Manifest): boolean {
  // Unknown client version never triggers the splash — a build that could
  // not bake its version must not loop the whole user base into a fake
  // "update" they already have.
  if (!CLIENT_VERSION) return false;
  return norm(man.version) !== norm(CLIENT_VERSION);
}

// ---------------------------------------------------------------------------
// splash UI — plain DOM, no framework: this runs before the app exists
// ---------------------------------------------------------------------------

const LOGO_SVG =
  '<svg viewBox="0 0 45 35" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
  '<path d="M4 0C1.79086 0 0 1.79086 0 4V27.2081C0 30.2751 3.30951 32.201 5.97608 30.6859L13.9629 26.1478C16.6295 24.6327 19.939 26.5587 19.939 29.6256V31C19.939 33.2091 21.7298 35 23.939 35H41C43.2091 35 45 33.2091 45 31V27.5586C45 25.3494 43.2091 23.5586 41 23.5586H35.2783C33.0691 23.5586 31.2783 21.7677 31.2783 19.5586V10.0519C31.2783 6.98497 27.9688 5.05899 25.3022 6.57411L17.3153 11.1121C14.6488 12.6273 11.3393 10.7013 11.3393 7.63433V4C11.3393 1.79086 9.54843 0 7.33929 0H4Z" fill="white"/></svg>';

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    // textContent/innerHTML are properties, not attributes — setAttribute
    // would silently produce an empty <style> and escaped-markup text
    if (k === "textContent" || k === "innerHTML") node[k] = v;
    else node.setAttribute(k, v);
  }
  for (const child of children) node.append(child);
  return node;
}

const CSS = `
#liner-upd { position:fixed; inset:0; z-index:2147483600; overflow-y:auto;
  font-family:Montserrat,Inter,system-ui,sans-serif; color:#fff;
  background:#0a0a12; }
.lu-glow, .lu-glow::before, .lu-glow::after { content:""; position:fixed; border-radius:999px; filter:blur(90px); pointer-events:none; }
.lu-glow { top:-18%; left:-12%; width:62vw; height:52vh; background:rgba(88,58,208,.5); }
.lu-glow::before { top:auto; bottom:-22%; right:-14%; left:auto; width:58vw; height:56vh; background:rgba(232,110,58,.34); }
.lu-glow::after { top:26%; right:8%; left:auto; width:34vw; height:34vh; background:rgba(226,74,134,.22); }
.lu-wrap { position:relative; min-height:100%; display:flex; flex-direction:column; align-items:center;
  justify-content:safe center; gap:18px; padding:34px 16px 40px; box-sizing:border-box; }
.lu-hero { display:flex; flex-direction:column; align-items:center; gap:10px; animation:lu-fade .5s ease-out both; }
.lu-hero svg { width:96px; height:auto; filter:drop-shadow(0 8px 30px rgba(140,120,255,.45)); animation:lu-logo .6s cubic-bezier(.2,.8,.2,1) both; }
.lu-name { font-size:30px; font-weight:800; letter-spacing:.01em; }
.lu-sub { font-size:12px; font-weight:600; letter-spacing:.14em; text-transform:uppercase; color:rgba(255,255,255,.55); }
.lu-card { width:min(440px,94vw); max-height:min(48vh,520px); overflow-y:auto; border-radius:24px;
  background:rgba(16,14,28,.55); border:1px solid rgba(255,255,255,.12);
  backdrop-filter:blur(24px); -webkit-backdrop-filter:blur(24px);
  box-shadow:0 30px 90px rgba(0,0,0,.55); padding:20px 20px 18px; box-sizing:border-box;
  animation:lu-rise .5s cubic-bezier(.2,.8,.2,1) both; }
.lu-cardhead { display:flex; align-items:center; justify-content:space-between; gap:10px; }
.lu-cardhead h2 { margin:0; font-size:17px; font-weight:800; }
.lu-badge { flex-shrink:0; font-size:10.5px; font-weight:700; letter-spacing:.06em; text-transform:uppercase;
  color:#fff; background:rgba(255,255,255,.14); border-radius:999px; padding:4px 10px; }
.lu-badge.live { background:rgba(64,200,120,.25); }
.lu-verline { margin:7px 0 0; font-size:12.5px; color:rgba(255,255,255,.72); font-variant-numeric:tabular-nums; }
.lu-divider { height:1px; background:rgba(255,255,255,.12); margin:14px 0; }
.lu-abouthead { display:flex; align-items:center; justify-content:space-between; font-size:13.5px; font-weight:800; }
.lu-reltitle { margin:10px 0 6px; font-size:14.5px; font-weight:700; line-height:1.35; }
.lu-entry { display:flex; gap:8px; align-items:baseline; margin:0 0 8px; font-size:12.5px; line-height:1.5; color:rgba(255,255,255,.82); }
.lu-tag { flex-shrink:0; font-size:9.5px; font-weight:800; letter-spacing:.05em; text-transform:uppercase;
  border-radius:6px; padding:2px 7px; margin-top:1px; }
/* the type suffix is prefixed with lu- ON PURPOSE: the raw type is a class
 * name too ("fixed"), and the app's Tailwind stylesheet owns ".fixed"
 * (position:fixed) — once the app had booted, every What's new tag was
 * lifted out of flow ON TOP of its text. The lu- prefix is collision-free.
 * NOTE: no backticks in this comment — it lives inside the CSS template
 * literal, and a raw backtick here silently truncates the whole stylesheet. */
.lu-tag.lu-added { background:rgba(63,174,90,.22); color:#7fe39c; }
.lu-tag.lu-fixed { background:rgba(74,144,226,.22); color:#8ab6f2; }
.lu-tag.lu-changed, .lu-tag.lu-removed { background:rgba(224,140,63,.22); color:#eeb27a; }
.lu-tag.lu-info { background:rgba(255,255,255,.12); color:rgba(255,255,255,.8); }
.lu-music { margin:14px 0 2px; font-size:13px; font-weight:600; color:rgba(255,255,255,.85); }
.lu-barwrap { width:100%; margin-top:16px; }
.lu-barhead { display:flex; justify-content:space-between; font-size:12px;
  color:rgba(255,255,255,.7); margin-bottom:8px; font-variant-numeric:tabular-nums; }
.lu-bar { height:6px; border-radius:999px; background:rgba(255,255,255,.14); overflow:hidden; }
.lu-fill { height:100%; width:0%; border-radius:999px; background:#fff; transition:width .25s ease; }
.lu-log { width:100%; height:120px; margin-top:14px; overflow-y:auto; text-align:left;
  font:11px/1.7 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; color:rgba(255,255,255,.6);
  background:rgba(255,255,255,.06); border-radius:10px; padding:10px 14px; box-sizing:border-box; }
.lu-log .ok::before { content:"✓ "; color:#8fd694; }
.lu-log .bad::before { content:"✗ "; color:#ff8a80; }
.lu-log .info::before { content:"· "; color:rgba(255,255,255,.4); }
.lu-ring { position:relative; margin:26px auto 0; height:56px; width:56px; }
.lu-ring i { position:absolute; height:6px; width:6px; border-radius:999px; background:#fff;
  animation:lu-dot 1.2s ease-in-out infinite; }
.lu-status { margin-top:16px; font-size:13px; color:rgba(255,255,255,.72); text-align:center; font-variant-numeric:tabular-nums; }
.lu-cta { all:unset; display:block; width:min(440px,94vw); margin:0 auto; box-sizing:border-box; text-align:center; cursor:pointer;
  background:linear-gradient(90deg,#2f6bff,#3ec6ff); color:#fff; font-size:14.5px; font-weight:800;
  border-radius:999px; padding:14px 18px; box-shadow:0 14px 40px rgba(47,107,255,.4);
  transition:transform .12s ease, filter .12s ease; animation:lu-rise .5s ease-out .1s both; }
.lu-cta:hover { filter:brightness(1.08); }
.lu-cta:active { transform:scale(.98); }
.lu-cta:disabled { opacity:.65; cursor:default; }
.lu-skip { all:unset; cursor:pointer; font-size:12px; font-weight:600; color:rgba(255,255,255,.55);
  padding:6px 10px; border-radius:8px; animation:lu-fade .5s ease-out .2s both; }
.lu-skip:hover { color:#fff; background:rgba(255,255,255,.08); }
.lu-min { all:unset; cursor:pointer; flex-shrink:0; width:26px; height:26px; display:flex;
  align-items:center; justify-content:center; border-radius:999px; background:rgba(255,255,255,.1);
  color:#fff; font-size:14px; font-weight:700; line-height:1; transition:background .12s ease, transform .12s ease; }
.lu-min:hover { background:rgba(255,255,255,.2); }
.lu-min:active { transform:scale(.92); }
.lu-bubble { all:unset; position:fixed; right:18px; bottom:18px; z-index:2147483599; cursor:pointer;
  display:flex; align-items:center; gap:9px; max-width:78vw; box-sizing:border-box; padding:10px 16px;
  border-radius:999px; background:rgba(16,14,28,.74); border:1px solid rgba(255,255,255,.16);
  backdrop-filter:blur(18px); -webkit-backdrop-filter:blur(18px);
  box-shadow:0 16px 44px rgba(0,0,0,.5); color:#fff; font-family:Montserrat,Inter,system-ui,sans-serif;
  font-size:12.5px; font-weight:700; animation:lu-rise .35s cubic-bezier(.2,.8,.2,1) both; }
.lu-bubble:hover { filter:brightness(1.14); }
.lu-bubble:active { transform:scale(.97); }
.lu-bdot { flex-shrink:0; width:8px; height:8px; border-radius:999px; background:#3ec6ff;
  box-shadow:0 0 10px rgba(62,198,255,.9); }
.lu-bdot.ready { background:#40c878; box-shadow:0 0 10px rgba(64,200,120,.9); }
.lu-bdot.bad { background:#ff8a80; box-shadow:0 0 10px rgba(255,138,128,.9); }
.lu-btext { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-variant-numeric:tabular-nums; }
@keyframes lu-dot { 0%,100% { opacity:.15; } 40% { opacity:1; } }
@keyframes lu-fade { from { opacity:0; } to { opacity:1; } }
@keyframes lu-rise { from { opacity:0; transform:translateY(10px); } to { opacity:1; transform:translateY(0); } }
@keyframes lu-logo { from { opacity:0; transform:scale(.94); } to { opacity:1; transform:scale(1); } }
@media (prefers-reduced-motion: reduce) {
  #liner-upd, .lu-hero svg, .lu-card, .lu-cta, .lu-skip, .lu-log, .lu-status, .lu-bubble { animation:none; }
  .lu-ring i { animation:none; opacity:.6; }
}
`;

let root: HTMLDivElement | null = null;

function ring(): HTMLDivElement {
  const box = el("div", { class: "lu-ring", "aria-hidden": "true" });
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const dot = el("i");
    dot.style.left = `${50 + 40 * Math.cos(angle)}%`;
    dot.style.top = `${50 + 40 * Math.sin(angle)}%`;
    dot.style.transform = "translate(-50%,-50%)";
    dot.style.animationDelay = `${i * 150}ms`;
    box.append(dot);
  }
  return box;
}

/** Hero + glass card shell shared by every screen. */
function openSurface(
  opts: { logoGlow?: boolean } = {},
): { wrap: HTMLDivElement; card: HTMLDivElement } {
  if (!root) {
    root = el("div", { id: "liner-upd", role: "alertdialog", "aria-label": "Liner update" });
    document.body.append(root);
  }
  root.replaceChildren(el("style", { textContent: CSS }), el("div", { class: "lu-glow", "aria-hidden": "true" }));
  const wrap = el("div", { class: "lu-wrap" });
  const hero = el("div", { class: "lu-hero" });
  const logoBox = el("div", { innerHTML: LOGO_SVG });
  const svg = logoBox.firstElementChild as SVGSVGElement | null;
  if (svg && opts.logoGlow === false) svg.style.filter = "none";
  hero.append(logoBox, el("div", { class: "lu-name", textContent: "Liner" }),
    el("div", { class: "lu-sub", textContent: "Website version" }));
  const card = el("div", { class: "lu-card" });
  wrap.append(hero, card);
  root.append(wrap);
  return { wrap, card };
}

function entriesFor(release: Release | null): HTMLElement {
  const box = el("div");
  if (!release) {
    box.append(el("p", { class: "lu-entry", textContent: "Performance and stability improvements." }));
    return box;
  }
  if (release.title) box.append(el("p", { class: "lu-reltitle", textContent: release.title }));
  for (const e of release.entries ?? []) {
    const type = (e.type ?? "info").toLowerCase();
    box.append(
      el("div", { class: "lu-entry" },
        el("span", { class: `lu-tag lu-${type}`, textContent: type }),
        el("span", { textContent: e.text ?? "" })),
    );
  }
  if (!box.childElementCount) {
    box.append(el("p", { class: "lu-entry", textContent: "Performance and stability improvements." }));
  }
  return box;
}

function logLine(log: HTMLElement, cls: string, text: string): void {
  const line = el("div", { class: cls, textContent: text });
  log.append(line);
  log.scrollTop = log.scrollHeight;
}

type Phase = "available" | "downloading" | "optimizing" | "ready" | "error";

// --- minimize to bubble -----------------------------------------------------
// The update card used to hold the whole page while it worked; the fine print
// even promised "you can keep using this window". The – button now keeps that
// promise: the card collapses into a small glass bubble in the bottom-right
// corner that mirrors progress live, and in the ready phase it keeps the
// finished update present until the user actually refreshes.

function ensureBubble(): HTMLButtonElement {
  if (bubble) return bubble;
  bubble = el("button", {
    class: "lu-bubble",
    "aria-live": "polite",
    "aria-label": "Liner update — tap to reopen the update screen",
  });
  bubbleDot = el("span", { class: "lu-bdot" });
  bubbleText = el("span", { class: "lu-btext" });
  bubble.append(bubbleDot, bubbleText);
  bubble.addEventListener("click", () => {
    minimized = false;
    bubble?.remove();
    bubble = null;
    bubbleDot = null;
    bubbleText = null;
    if (root) root.style.display = "";
  });
  document.body.append(bubble);
  return bubble;
}

function setBubble(text: string, dot: "" | "ready" | "bad" = ""): void {
  if (!minimized) return;
  ensureBubble();
  if (bubbleText) bubbleText.textContent = text;
  if (bubbleDot) bubbleDot.className = `lu-bdot${dot ? ` ${dot}` : ""}`;
}

function minimize(): void {
  if (!root) return;
  minimized = true;
  root.style.display = "none";
  ensureBubble();
}

/** The – button that collapses the current card into the corner bubble. */
function minBtn(): HTMLButtonElement {
  const b = el("button", {
    class: "lu-min",
    "aria-label": "Minimize the update screen and keep listening",
    textContent: "–",
  });
  b.addEventListener("click", minimize);
  return b;
}

function render(man: Manifest, phase: Phase, notes?: { total: Release | null }): void {
  const version = norm(man.version);
  const { card } = openSurface();

  const totalBytes = (man.assets ?? []).reduce((s, a) => s + (a.bytes || 0), 0);

  if (phase === "available" || phase === "error") {
    const head = el("div", { class: "lu-cardhead" },
      el("h2", { textContent: "Software version" }),
      el("span", { class: "lu-badge", textContent: phase === "error" ? "Retrying" : "Update available" }),
      minBtn());
    card.append(head,
      el("p", { class: "lu-verline", textContent: `v${version} · ${totalBytes > 0 ? fmtBytes(totalBytes) : "update"}${man.generatedAt ? ` · ${new Date(man.generatedAt).toLocaleDateString()}` : ""}` }),
      el("div", { class: "lu-divider" }));
    const about = el("div", { class: "lu-abouthead" },
      el("span", { textContent: "About this update" }));
    card.append(about, entriesFor(notes?.total ?? null));
    if (phase === "error") {
      card.append(el("p", { class: "lu-status", textContent: "The download failed — press the button to retry." }));
    }
    const btn = el("button", { class: "lu-cta", textContent: phase === "error" ? "Retry update" : "Download update" });
    btn.addEventListener("click", () => {
      if (running) return;
      render(man, "downloading", notes);
    });
    const skip = el("button", { class: "lu-skip", textContent: "Continue on this version" });
    skip.addEventListener("click", () => {
      dismissedVersion = version;
      closeSplash();
    });
    (root!.querySelector(".lu-wrap") ?? root!).append(btn, skip);
    setBubble(
      phase === "error" ? "Update failed — tap to retry" : `Update available · v${version}`,
      phase === "error" ? "bad" : "",
    );
    return;
  }

  if (phase === "downloading") {
    card.append(
      el("div", { class: "lu-cardhead" },
        el("h2", { textContent: "Downloading update" }),
        el("span", { class: "lu-badge", textContent: `v${version}` }),
        minBtn()),
      el("p", { class: "lu-verline", textContent: "you can keep using this window — minimize the card and keep listening while it downloads" }),
    );
    const head = el("div", { class: "lu-barhead" });
    const pct = el("span", { textContent: "0%" });
    const bytes = el("span", { textContent: "" });
    head.append(pct, bytes);
    card.append(
      el("div", { class: "lu-barwrap" }, head, el("div", { class: "lu-bar" }, el("div", { class: "lu-fill" }))),
    );
    const log = el("div", { class: "lu-log", "aria-live": "polite" });
    card.append(log);
    void runUpdate(man, notes, { pct, bytes, fill: card.querySelector(".lu-fill") as HTMLElement, log });
    setBubble("Downloading update… 0%");
    return;
  }

  if (phase === "optimizing") {
    card.append(
      el("div", { class: "lu-cardhead" },
        el("h2", { textContent: "Update finished" }),
        el("span", { class: "lu-badge live", textContent: `v${version}` }),
        minBtn()),
      el("p", { class: "lu-verline", textContent: "please let us prepare everything and optimize for a better experience" }),
      el("div", { class: "lu-divider" }),
      ring(),
      el("p", { class: "lu-status", "aria-live": "polite", textContent: "Getting ready…" }),
    );
    void runOptimize(man, card.querySelector(".lu-status") as HTMLElement);
    return;
  }

  // ready — the download AND the apply are done; the user presses refresh
  card.append(
    el("div", { class: "lu-cardhead" },
      el("h2", { textContent: "Everything is ready" }),
      el("span", { class: "lu-badge live", textContent: `v${version}` }),
      minBtn()),
    el("p", { class: "lu-verline", textContent: "Update finished — please refresh the page to start the new version." }),
    el("div", { class: "lu-divider" }),
    el("p", { class: "lu-music", textContent: `v${version} is installed and waiting. Refresh whenever you like — your music keeps playing until then.` }),
  );
  const btn = el("button", { class: "lu-cta", textContent: "Refresh now" });
  btn.addEventListener("click", () => {
    btn.disabled = true;
    location.reload();
  });
  (root!.querySelector(".lu-wrap") ?? root!).append(btn);
  setBubble("Update ready — tap to refresh", "ready");
}

function closeSplash(): void {
  root?.remove();
  root = null;
  shownForVersion = "";
  minimized = false;
  bubble?.remove();
  bubble = null;
  bubbleDot = null;
  bubbleText = null;
}

// ---------------------------------------------------------------------------
// the update pipeline — real bytes, staged into the service worker's cache
// ---------------------------------------------------------------------------

type Progress = { pct?: HTMLElement; bytes?: HTMLElement; fill?: HTMLElement; log: HTMLElement };

async function runUpdate(man: Manifest, notes: { total: Release | null } | undefined, p?: Progress): Promise<void> {
  if (running) return;
  running = true;
  const log = p?.log ?? el("div");
  const assets = (man.assets ?? []).map((a) => ({ path: sameOriginAsset(a.path) ?? "", bytes: a.bytes || 0 }))
    .filter((a) => a.path);
  const goto = (phase: Phase): void => {
    running = false;
    render(man, phase, notes);
  };

  if (!assets.length) {
    // No asset list to pre-fetch — still fine: the reload itself pulls the
    // new shell. Skip straight to the optimize/apply step.
    running = false;
    render(man, "optimizing", notes);
    return;
  }

  try {
    const totalsKnown = assets.every((a) => a.bytes > 0);
    const totalBytes = assets.reduce((sum, a) => sum + a.bytes, 0);
    let done = 0;
    let received = 0;
    const failures: string[] = [];
    const downloaded = new Map<string, ArrayBuffer>(); // the real payload
    const queue = [...assets];

    const setProgress = (): void => {
      const ratio = totalsKnown ? received / Math.max(1, totalBytes) : done / assets.length;
      const pctStr = `${Math.min(100, Math.round(ratio * 100))}%`;
      if (p?.fill) p.fill.style.width = pctStr;
      if (p?.pct) p.pct.textContent = pctStr;
      if (p?.bytes && totalsKnown) p.bytes.textContent = `${fmtBytes(received)} / ${fmtBytes(totalBytes)}`;
      if (minimized) setBubble(`Downloading update… ${pctStr}`);
    };

    const one = async (asset: { path: string; bytes: number }): Promise<void> => {
      let fileBytes = 0;
      try {
        const res = await fetch(asset.path, { cache: "default" });
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        const chunks: Uint8Array[] = [];
        const reader = res.body.getReader();
        for (;;) {
          const { done: fin, value } = await reader.read();
          if (fin) break;
          fileBytes += value.length;
          received += value.length;
          chunks.push(value);
          setProgress();
        }
        const parts: Uint8Array[] = chunks;
        const merged = new Uint8Array(fileBytes);
        let off = 0;
        for (const c of parts) {
          merged.set(c, off);
          off += c.length;
        }
        downloaded.set(asset.path, merged.buffer);
        done += 1;
        logLine(log, "ok", `${asset.path.replace("/liner/", "")} — ${fmtBytes(fileBytes)}`);
      } catch (err) {
        failures.push(asset.path);
        logLine(log, "bad", `${asset.path.replace("/liner/", "")} — ${err instanceof Error ? err.message : "network error"}`);
      }
    };

    logLine(log, "info", `fetching ${assets.length} files …`);
    const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
      for (;;) {
        const next = queue.shift();
        if (!next) return;
        await one(next);
      }
    });
    await Promise.all(workers);
    setProgress();

    if (failures.length) {
      logLine(log, "bad", `${failures.length} file(s) failed`);
      goto("error");
      return;
    }

    logLine(log, "ok", "download complete");
    stashAssets(downloaded);
    running = false;
    render(man, "optimizing", notes);
  } catch (err) {
    logLine(log, "bad", err instanceof Error ? err.message : "unexpected error");
    goto("error");
  }
}

/** The downloaded payload, held between the download and the apply. */
type StashedAsset = { path: string; bytes: ArrayBuffer; type: string };
let stash: StashedAsset[] = [];

function stashAssets(map: Map<string, ArrayBuffer>): void {
  stash = [...map.entries()].map(([path, bytes]) => {
    let type = "application/octet-stream";
    if (path.endsWith(".js")) type = "text/javascript; charset=utf-8";
    else if (path.endsWith(".css")) type = "text/css; charset=utf-8";
    else if (path.endsWith(".html")) type = "text/html; charset=utf-8";
    else if (path.endsWith(".json")) type = "application/json";
    else if (path.endsWith(".png")) type = "image/png";
    else if (path.endsWith(".svg")) type = "image/svg+xml";
    else if (path.endsWith(".ico")) type = "image/x-icon";
    else if (path.endsWith(".woff2")) type = "font/woff2";
    return { path, bytes, type };
  });
}

/**
 * The real apply: every downloaded asset goes into the service worker's
 * shell cache, and the new shell document is refreshed alongside — after
 * the reload the new version boots from staged bytes, even offline.
 */
async function runOptimize(man: Manifest, status: HTMLElement): Promise<void> {
  if (running) return;
  running = true;
  const version = norm(man.version);
  try {
    const list = [...stash];
    if (typeof caches !== "undefined" && list.length) {
      const cache = await caches.open(SHELL_CACHE);
      let applied = 0;
      for (const item of list) {
        const res = new Response(item.bytes, {
          headers: { "content-type": item.type, "cache-control": "public, max-age=31536000, immutable" },
        });
        await cache.put(item.path, res);
        applied += 1;
        status.textContent = `Optimizing… ${applied}/${list.length}`;
        if (minimized) setBubble(status.textContent);
      }
      // the new shell document itself — served network-first anyway, but a
      // warm copy makes the post-refresh boot instant (and offline-ready)
      const doc = await fetch("/liner/index.html", { cache: "no-store" });
      if (doc.ok) {
        await cache.put("/liner/index.html", doc.clone());
        await cache.put("/liner/", doc.clone()).catch(() => {});
      }
    } else {
      // no CacheStorage (private mode etc.) — the reload still pulls
      // everything fresh from the network
      await new Promise((r) => setTimeout(r, 400));
    }
    stash = [];
    // remember the applied version so the next boot shows the one-time
    // "update is done" setup screen
    try {
      localStorage.setItem(APPLIED_KEY, JSON.stringify({ version, at: Date.now() }));
    } catch { /* private mode — the setup screen just never shows */ }
    status.textContent = "Everything is ready.";
    if (minimized) setBubble("Preparing the update…", "ready");
    await new Promise((r) => setTimeout(r, 700));
    running = false;
    render(man, "ready");
  } catch {
    status.textContent = "Preparing failed — the refresh will still fetch the new version.";
    if (minimized) setBubble("Update ready — tap to refresh", "ready");
    running = false;
    await new Promise((r) => setTimeout(r, 1200));
    render(man, "ready");
  }
}

// ---------------------------------------------------------------------------
// the one-time post-update setup screen (ColorOS-style "what's new")
// ---------------------------------------------------------------------------

function renderWhatsNew(release: Release | null, version: string): void {
  const { card } = openSurface({ logoGlow: true });
  card.append(
    // the owner asked the welcome screen to SAY the update succeeded, with
    // the version and the release notes right on it
    el("div", { class: "lu-cardhead" },
      el("h2", { textContent: "Update successful" }),
      el("span", { class: "lu-badge live", textContent: "Installed" })),
    el("p", { class: "lu-verline", textContent: `v${version}${release?.date ? ` · ${release.date}` : ""} — the update was applied, you are running the new version` }),
    el("div", { class: "lu-divider" }),
    el("div", { class: "lu-abouthead" }, el("span", { textContent: "What's new" })),
    entriesFor(release),
    el("p", { class: "lu-music", textContent: "Ready to listen some music?" }),
  );
  const btn = el("button", { class: "lu-cta", textContent: "Let's go!" });
  btn.addEventListener("click", () => {
    try {
      localStorage.setItem(ACK_KEY, version);
    } catch { /* private mode */ }
    closeSplash();
  });
  (root!.querySelector(".lu-wrap") ?? root!).append(btn);
}

async function maybeShowWhatsNew(): Promise<void> {
  if (!CLIENT_VERSION) return;
  let applied: { version?: string } | null = null;
  try {
    applied = JSON.parse(localStorage.getItem(APPLIED_KEY) ?? "null") as {
      version?: string;
    } | null;
  } catch {
    applied = null;
  }
  // why this boot may deserve the greeting: an in-app download applied
  // exactly this version, or the shell silently landed something the client
  // has never run (network-first document — see silentUpdateVersion)
  const appliedCurrent = norm(applied?.version ?? "") === norm(CLIENT_VERSION);
  const silent = appliedCurrent ? null : silentUpdateVersion();
  const version = appliedCurrent
    ? norm(CLIENT_VERSION)
    : (silent?.version ?? "");
  if (!version) return;
  // a silent REBUILD of the same version always greets the boot it lands on
  // (the baseline is re-recorded on read, so it shows exactly once) — even
  // if that version was acknowledged before: new code deserves the note
  if (!appliedCurrent && silent?.reason === "build") {
    const data = await fetchChangelog();
    renderWhatsNew(releaseFor(data, version), version);
    return;
  }
  let ack = "";
  try {
    ack = norm(localStorage.getItem(ACK_KEY) ?? "");
  } catch { /* private mode — show the screen every boot? no: skip it */ }
  if (!ack) {
    const data = await fetchChangelog();
    renderWhatsNew(releaseFor(data, version), version);
    return;
  }
  if (ack !== version) {
    // a NEWER applied version than the one acknowledged → show again
    const data = await fetchChangelog();
    renderWhatsNew(releaseFor(data, version), version);
  }
}

// ---------------------------------------------------------------------------
// detection: boot + every 5 minutes + on tab focus
// ---------------------------------------------------------------------------

let lastCheck = 0;

async function check(): Promise<void> {
  lastCheck = Date.now();
  const man = await fetchManifest();
  if (!man || !updateAvailable(man)) return;
  const version = norm(man.version);
  if (running || shownForVersion === version || dismissedVersion === version) return;
  shownForVersion = version;
  const data = await fetchChangelog();
  render(man, "available", { total: releaseFor(data, version) });
}

function boot(): void {
  void maybeShowWhatsNew();
  void check();
  setInterval(() => void check(), POLL_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && Date.now() - lastCheck > VISIBILITY_MIN_MS) {
      void check();
    }
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot, { once: true });
} else {
  boot();
}
