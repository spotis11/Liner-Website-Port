// ---------------------------------------------------------------------------
// Liner web shell — in-app updater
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
//   3. Mismatch → the splash appears automatically: "New update available"
//      with an Update button. Nothing is applied until the user presses it —
//      then the new assets are really downloaded (progress bar + per-file
//      logs, bytes counted off the wire), a "Getting ready…" step verifies
//      the download and warms the new shell, and only then the page reloads
//      into the new version.
//   4. While the app stays open the manifest is re-checked every 5 minutes
//      and whenever the tab becomes visible again, so a deploy made mid-
//      session still reaches the user through the same splash.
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

// Baked by build_beta_shell.sh; guarded with typeof so a build that forgets
// the define degrades to "" instead of throwing a ReferenceError.
declare const __LINER_CLIENT_VERSION__: string;
const CLIENT_VERSION: string =
  typeof __LINER_CLIENT_VERSION__ === "string" ? __LINER_CLIENT_VERSION__ : "";

const MANIFEST_URL = "/liner/version.json";
const POLL_MS = 5 * 60 * 1000;
const VISIBILITY_MIN_MS = 60 * 1000;
const CONCURRENCY = 2;

const norm = (v: string): string => v.trim().replace(/^[vV]/, "");
const fmtBytes = (n: number): string =>
  n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

let shownForVersion = ""; // version currently on screen ("" = none)
let dismissedVersion = ""; // version the user deferred this session
let running = false;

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

let root: HTMLDivElement | null = null;

const CSS = `
#liner-upd { position:fixed; inset:0; z-index:10000; display:flex; flex-direction:column;
  align-items:center; justify-content:center; background:#000; color:#fff;
  font-family:Montserrat,ui-sans-serif,system-ui,sans-serif; text-align:center;
  animation:lu-fade .5s ease both; }
#liner-upd button, #liner-upd a { font-family:inherit; }
.lu-logo { width:64px; height:auto; animation:lu-logo .9s ease-out both; }
.lu-word { margin-top:18px; font-size:28px; font-weight:600; letter-spacing:-0.01em;
  animation:lu-fade .9s ease-out .15s both; }
.lu-title { margin-top:26px; font-size:17px; font-weight:600; animation:lu-fade .5s ease-out .2s both; }
.lu-vers { margin-top:8px; font-size:13px; color:rgba(255,255,255,.65);
  font-variant-numeric:tabular-nums; animation:lu-fade .5s ease-out .25s both; }
.lu-btn { margin-top:24px; padding:11px 34px; border:none; border-radius:999px; cursor:pointer;
  background:#fff; color:#000; font-size:14px; font-weight:600; animation:lu-fade .5s ease-out .3s both;
  transition:opacity .15s ease; }
.lu-btn:hover { opacity:.85; }
.lu-btn:disabled { opacity:.4; cursor:default; }
.lu-skip { margin-top:14px; background:none; border:none; padding:4px 8px; cursor:pointer;
  font-size:12px; color:rgba(255,255,255,.5); text-decoration:underline; text-underline-offset:3px; }
.lu-skip:hover { color:rgba(255,255,255,.8); }
.lu-barwrap { width:min(340px,80vw); margin-top:22px; }
.lu-barhead { display:flex; justify-content:space-between; font-size:12px;
  color:rgba(255,255,255,.7); margin-bottom:8px; font-variant-numeric:tabular-nums; }
.lu-bar { height:6px; border-radius:999px; background:rgba(255,255,255,.14); overflow:hidden; }
.lu-fill { height:100%; width:0%; border-radius:999px; background:#fff; transition:width .25s ease; }
.lu-log { width:min(430px,86vw); height:132px; margin-top:18px; overflow-y:auto; text-align:left;
  font:11px/1.7 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; color:rgba(255,255,255,.6);
  background:rgba(255,255,255,.06); border-radius:10px; padding:10px 14px;
  animation:lu-fade .5s ease-out .35s both; }
.lu-log .ok::before { content:"✓ "; color:#8fd694; }
.lu-log .bad::before { content:"✗ "; color:#ff8a80; }
.lu-log .info::before { content:"· "; color:rgba(255,255,255,.4); }
.lu-ring { position:relative; margin-top:34px; height:56px; width:56px; }
.lu-ring i { position:absolute; height:6px; width:6px; border-radius:999px; background:#fff;
  animation:lu-dot 1.2s ease-in-out infinite; }
.lu-status { margin-top:22px; font-size:14px; color:rgba(255,255,255,.7); }
@keyframes lu-dot { 0%,100% { opacity:.15; } 40% { opacity:1; } }
@keyframes lu-fade { from { opacity:0; } to { opacity:1; } }
@keyframes lu-logo { from { opacity:0; transform:scale(.94); } to { opacity:1; transform:scale(1); } }
@media (prefers-reduced-motion: reduce) {
  #liner-upd, .lu-logo, .lu-word, .lu-title, .lu-vers, .lu-btn, .lu-skip, .lu-log, .lu-status { animation:none; }
  .lu-ring i { animation:none; opacity:.6; }
}
`;

const LOGO_SVG =
  '<svg class="lu-logo" viewBox="0 0 45 35" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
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

type Phase = "available" | "downloading" | "preparing" | "error";

function render(man: Manifest, phase: Phase): void {
  const version = man.version;
  if (!root) {
    root = el("div", { id: "liner-upd", role: "alertdialog", "aria-label": "Liner update" });
    document.body.append(root);
  }
  root.replaceChildren(el("style", { textContent: CSS }), el("div", { innerHTML: LOGO_SVG }));
  const card = root.lastElementChild as HTMLElement;
  card.append(el("p", { class: "lu-word", textContent: "Liner" }));

  const download = (): void => {
    if (running) return;
    render(man, "downloading");
  };

  if (phase === "available" || phase === "error") {
    card.append(
      el("p", { class: "lu-title", textContent: phase === "error" ? "Update failed" : "New update available" }),
      el("p", {
        class: "lu-vers",
        textContent: CLIENT_VERSION ? `v${norm(CLIENT_VERSION)} → v${norm(version)}${phase === "error" ? " — the download will be retried" : ""}` : `A new version (${norm(version)}) is ready to install`,
      }),
    );
    const btn = el("button", {
      class: "lu-btn",
      textContent: phase === "error" ? "Retry update" : "Update now",
    });
    btn.addEventListener("click", download);
    const skip = el("button", { class: "lu-skip", textContent: "Continue on this version" });
    skip.addEventListener("click", () => {
      dismissedVersion = norm(version);
      closeSplash();
    });
    card.append(btn, skip);
    return;
  }

  if (phase === "downloading") {
    card.append(el("p", { class: "lu-title", textContent: "Downloading new update" }),
      el("p", { class: "lu-vers", textContent: "this can take a few minutes — you can keep this window open" }));
    const head = el("div", { class: "lu-barhead" });
    const pct = el("span", { textContent: "0%" });
    const bytes = el("span", { textContent: "" });
    head.append(pct, bytes);
    card.append(
      el("div", { class: "lu-barwrap" }, head, el("div", { class: "lu-bar" }, el("div", { class: "lu-fill" }))),
    );
    const log = el("div", { class: "lu-log", "aria-live": "polite" });
    card.append(log);
    void runUpdate(man, { pct, bytes, fill: card.querySelector(".lu-fill") as HTMLElement, log });
    return;
  }

  // preparing
  card.append(el("p", { class: "lu-title", textContent: "Getting ready…" }),
    el("p", { class: "lu-vers", textContent: `preparing v${norm(version)} — the app restarts by itself` }));
  const log = el("div", { class: "lu-log", "aria-live": "polite" });
  card.append(ring(), log);
  void runPrepare(man, log);
}

function closeSplash(): void {
  root?.remove();
  root = null;
  shownForVersion = "";
}

function logLine(log: HTMLElement, cls: string, text: string): void {
  const line = el("div", { class: cls, textContent: text });
  log.append(line);
  log.scrollTop = log.scrollHeight;
}

// ---------------------------------------------------------------------------
// the update pipeline — real bytes, real logs, apply only at the end
// ---------------------------------------------------------------------------

type Progress = { pct?: HTMLElement; bytes?: HTMLElement; fill?: HTMLElement; log: HTMLElement };

async function runUpdate(man: Manifest, p?: Progress): Promise<void> {
  if (running) return;
  running = true;
  const log = p?.log ?? el("div");
  const assets = (man.assets ?? []).map((a) => ({ path: sameOriginAsset(a.path) ?? "", bytes: a.bytes || 0 }))
    .filter((a) => a.path);
  const goto = (phase: Phase): void => {
    running = false;
    render(man, phase);
  };

  if (!assets.length) {
    // No asset list to pre-fetch — still fine: the reload itself pulls the
    // new shell. Go straight to preparing.
    running = false;
    render(man, "preparing");
    return;
  }

  try {
    const totalsKnown = assets.every((a) => a.bytes > 0);
    const totalBytes = assets.reduce((sum, a) => sum + a.bytes, 0);
    let done = 0;
    let received = 0;
    const failures: string[] = [];
    const queue = [...assets];

    const setProgress = (): void => {
      const ratio = totalsKnown ? received / Math.max(1, totalBytes) : done / assets.length;
      if (p?.fill) p.fill.style.width = `${Math.min(100, Math.round(ratio * 100))}%`;
      if (p?.pct) p.pct.textContent = `${Math.min(100, Math.round(ratio * 100))}%`;
      if (p?.bytes && totalsKnown) p.bytes.textContent = `${fmtBytes(received)} / ${fmtBytes(totalBytes)}`;
    };

    const one = async (asset: { path: string; bytes: number }): Promise<void> => {
      let fileBytes = 0;
      try {
        const res = await fetch(asset.path, { cache: "default" });
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        const reader = res.body.getReader();
        for (;;) {
          const { done: fin, value } = await reader.read();
          if (fin) break;
          fileBytes += value.length;
          received += value.length;
          setProgress();
        }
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
    goto("preparing");
  } catch (err) {
    logLine(log, "bad", err instanceof Error ? err.message : "unexpected error");
    goto("error");
  }
}

async function runPrepare(man: Manifest, log: HTMLElement): Promise<void> {
  if (running) return;
  running = true;
  try {
    logLine(log, "info", "getting ready …");
    // Warm the new shell document into the HTTP cache so the reload that
    // applies the update starts drawing immediately.
    await fetch("/liner/", { cache: "reload" });
    logLine(log, "ok", "new version verified");
    logLine(log, "info", "launching v" + norm(man.version) + " …");
    await new Promise((r) => setTimeout(r, 900));
    location.reload();
  } catch (err) {
    logLine(log, "bad", err instanceof Error ? err.message : "prepare failed");
    running = false;
    render(man, "error");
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
  render(man, "available");
}

function boot(): void {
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
