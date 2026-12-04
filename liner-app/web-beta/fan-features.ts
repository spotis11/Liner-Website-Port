/*
 * Liner 0.2.20 beta web shell — fan feature layer (DOM side).
 *
 * Runs AFTER the beta app module. The fan features live INSIDE the app's
 * own surfaces — no floating buttons (the owner explicitly rejected a dock):
 *
 *   1. AI Translate → a pill in the fullscreen player's top-right corner;
 *                     it TOGGLES the app's own AI translate feature — the
 *                     same store Settings → AI Translate drives — through a
 *                     window-event bridge (features/lyrics/aiTranslate/
 *                     fanBridge.ts). The old fan-side translate panel is
 *                     gone: it was an island, disconnected from the real
 *                     feature.
 *
 * Data comes from the shim (loaded before the app):
 *   window.__linerFanState  — { status, track, positionMs, durationMs }
 *   events "liner-web-state" / "liner-web-lyrics"
 */

// ---------------------------------------------------------------------------
// shared helpers
// ---------------------------------------------------------------------------

interface FanWin extends Window {
  /** mirrored by the renderer's fanBridge — the app's own AI translate */
  __linerAiTranslateEnabled?: boolean;
}

const w = window as unknown as FanWin;
const doc = document;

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

const FAN_CSS = `
/* fullscreen top notch: the corner AI Translate pill */
.lf-corner{position:absolute;top:6px;right:6px;z-index:30;pointer-events:none}
.lf-glass{pointer-events:auto;display:flex;align-items:center;border-radius:11px;background:rgba(0,0,0,.45);backdrop-filter:blur(2px);-webkit-backdrop-filter:blur(2px);padding:3px 5px;color:#fff;box-shadow:0 2px 10px rgba(0,0,0,.25)}
.lf-chip{display:flex;align-items:center;gap:6px;height:26px;padding:0 8px;border:0;border-radius:9px;background:transparent;color:rgba(255,255,255,.8);font:500 12px/1 Montserrat,Inter,system-ui,sans-serif;cursor:pointer;white-space:nowrap;transition:background-color .15s,color .15s,transform .1s}
.lf-chip:hover{background:rgba(255,255,255,.1);color:#fff}
.lf-chip:active{transform:scale(.96)}
/* active = the app's own AI translate is ON (same store as Settings) */
.lf-chip.on{background:rgba(120,220,150,.22);color:#b8f5cf}
.lf-chip.on:hover{background:rgba(120,220,150,.3)}
`;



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

/** AI Translate sits in the top-right corner of the fullscreen player, the
 * mirror of the close notch. It TOGGLES the app's own AI translate feature —
 * the same store Settings → AI Translate drives: the click dispatches
 * liner-ai-translate-toggle, the renderer's fanBridge flips the store and
 * mirrors the state back as liner-ai-translate-state. (The old fan-side
 * translate panel was an island: clicking it never affected the actual
 * translation — the owner's report.) */
function injectAiCorner(host: HTMLElement): void {
  if (doc.querySelector('[data-liner-fan="ai-corner"]')) return;
  const chip = notchChip("AI Translate", ICON_TRANSLATE, () => {
    window.dispatchEvent(new Event("liner-ai-translate-toggle"));
  });
  const sync = (): void => {
    const on = w.__linerAiTranslateEnabled === true;
    chip.classList.toggle("on", on);
    chip.setAttribute("aria-pressed", on ? "true" : "false");
  };
  window.addEventListener("liner-ai-translate-state", sync);
  sync();
  host.appendChild(
    el("div", { "data-liner-fan": "ai-corner", class: "lf-corner" },
      el("div", { class: "lf-glass" }, chip)),
  );
}

function injectNotchTools(): void {
  const top = offsetPillContainer();
  if (!top?.parentElement) return;
  injectAiCorner(top.parentElement);
}

// ---------------------------------------------------------------------------
// boot
// ---------------------------------------------------------------------------

let scanScheduled = false;

function scanDom(): void {
  scanScheduled = false;
  try {
    injectNotchTools();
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
  // a theme picked in an older build dies here — the app's original canvas
  // is the only fullscreen lyrics from now on
  try { localStorage.removeItem("liner_web_lyric_style"); } catch { /* private mode */ }
}

if (doc.readyState === "loading") {
  doc.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
