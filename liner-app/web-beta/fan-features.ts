/*
 * Liner 0.2.20 beta web shell — fan feature layer (DOM side).
 *
 * Runs AFTER the beta app module. One fan feature remains: the AI Translate
 * on/off toggle, docked INSIDE the fullscreen player's own top-right corner
 * container (a flex sibling of the Liner Sync pill) — no floating chip, no
 * floating panel, no backdrop.
 *
 * Pressing it dispatches "liner-ai-translate-toggle" to the renderer's own
 * bridge (features/lyrics/aiTranslate/fanBridge.ts), which flips the same
 * persisted store Settings → AI Translate drives. With translation ON, the
 * app's canvas lyrics renderer draws translated subtitle rows right under the
 * original lines, sweeping word by word on the sung words' own timings —
 * syllable by syllable on syllable-synced sheets, exactly like the original
 * lyrics. OFF removes the translated rows immediately. The bridge mirrors the
 * state back as window.__linerAiTranslateEnabled and
 * "liner-ai-translate-state", so the toggle's lit state is always truthful.
 */

interface FanWin extends Window {
  /** mirrored by the renderer's fanBridge — the app's own AI translate */
  __linerAiTranslateEnabled?: boolean;
}

const w = window as unknown as FanWin;
const doc = document;

const TOGGLE_EVENT = "liner-ai-translate-toggle";
const STATE_EVENT = "liner-ai-translate-state";
const AI_STORE_KEY = "liner_ai_translate_v1";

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
/* the AI Translate toggle's glass dock — the same look as the app's notch
 * pill. It sits INSIDE the app's own top-right corner container, as a flex
 * sibling of the Liner Sync pill, so no corner overlay is needed here */
.lf-glass{pointer-events:auto;display:flex;align-items:center;border-radius:11px;background:rgba(0,0,0,.45);backdrop-filter:blur(2px);-webkit-backdrop-filter:blur(2px);padding:3px 5px;color:#fff;box-shadow:0 2px 10px rgba(0,0,0,.25)}
.lf-chip{display:flex;align-items:center;gap:6px;height:26px;padding:0 8px;border:0;border-radius:9px;background:transparent;color:rgba(255,255,255,.8);font:500 12px/1 Montserrat,Inter,system-ui,sans-serif;cursor:pointer;white-space:nowrap;transition:background-color .15s,color .15s,transform .1s}
.lf-chip:hover{background:rgba(255,255,255,.1);color:#fff}
.lf-chip:active{transform:scale(.96)}
/* lit = the app's own AI translate is ON (same store as Settings) */
.lf-chip.on{background:rgba(120,220,150,.22);color:#b8f5cf}
.lf-chip.on:hover{background:rgba(120,220,150,.3)}
`;

/** The fullscreen player's top-right corner — the app's OWN container
 * (`absolute top-1.5 right-1.5 z-30` in the compiled bundle). It stays mounted
 * while the fullscreen player is up and holds the Liner Sync pill; the AI
 * toggle mounts beside it and rides every notch animation and layout change
 * for free. */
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

/** Enabled state straight from the renderer's mirror, with the persisted
 * store as a boot-time fallback in case the pill mounts before fanBridge
 * installs. Once installed, the bridge's state events drive it. */
function translateEnabled(): boolean {
  if (typeof w.__linerAiTranslateEnabled === "boolean") {
    return w.__linerAiTranslateEnabled;
  }
  try {
    const raw = localStorage.getItem(AI_STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { state?: { enabled?: boolean } };
      if (typeof parsed.state?.enabled === "boolean") return parsed.state.enabled;
    }
  } catch { /* private mode / unreadable store */ }
  return true;
}

function syncChip(chip: HTMLButtonElement): void {
  const on = translateEnabled();
  chip.classList.toggle("on", on);
  chip.setAttribute("aria-pressed", on ? "true" : "false");
  chip.title = on
    ? "AI Translate: ON — translated lyrics under the original, synced word by word"
    : "AI Translate: OFF — turn on translated lyrics under the original";
}

function injectAiCorner(): void {
  const corner = syncCornerContainer();
  if (!corner || corner.querySelector('[data-liner-fan="ai-chip"]')) return;
  const chip = el("button", {
    type: "button",
    class: "lf-chip",
    "aria-label": "AI Translate",
    "data-liner-fan": "ai-chip",
    "data-no-window-drag": "",
  });
  chip.appendChild(svgIcon(ICON_TRANSLATE));
  chip.appendChild(doc.createTextNode("AI Translate"));
  chip.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    w.dispatchEvent(new Event(TOGGLE_EVENT));
  });
  syncChip(chip);
  corner.style.display = "flex";
  corner.style.alignItems = "center";
  corner.style.gap = "8px";
  corner.insertBefore(
    el("div", { "data-liner-fan": "ai-glass", class: "lf-glass" }, chip),
    corner.firstChild,
  );
}

w.addEventListener(STATE_EVENT, () => {
  const chip = doc.querySelector('[data-liner-fan="ai-chip"]');
  if (chip instanceof HTMLButtonElement) syncChip(chip);
});

// ---------------------------------------------------------------------------
// boot
// ---------------------------------------------------------------------------

let scanScheduled = false;

function scanDom(): void {
  scanScheduled = false;
  try {
    injectAiCorner();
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
  // a theme picked in an older build dies here — the app's original canvas
  // is the only fullscreen lyrics from now on
  try { localStorage.removeItem("liner_web_lyric_style"); } catch { /* private mode */ }
}

if (doc.readyState === "loading") {
  doc.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
