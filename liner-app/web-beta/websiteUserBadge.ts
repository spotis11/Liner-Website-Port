/*
 * Website User badge for the 0.2.20 beta web shell.
 *
 * Port of commit ef64b94 ("Add Website User badge for upstream accounts on the
 * web port") to the compiled beta renderer. Shows a blue seal-check next to the
 * display name for real Liner (upstream) accounts signed in through the website
 * port — platform "web" + a session that is NOT website-minted (at_/rt_ tokens).
 * Website-minted accounts (Discord, guest, local email) never get it.
 *
 * Rendered on:
 *  - Settings -> Account tab profile header ([data-badge-align])
 *  - Own profile card ([data-badge-align])
 *  - Settings sidebar user footer
 */

const SESSION_KEY = "liner_auth_session";
const LABEL = "Website User";
const BADGE_ATTR = "data-liner-website-badge";

const BADGE_CSS = `
.lf-website-badge{display:inline-flex;align-items:center;justify-content:center;flex:none;width:1em;height:1em;min-width:15px;min-height:15px;border-radius:999px;background:rgba(59,130,246,.12);color:#3b82f6;vertical-align:middle;line-height:1;cursor:help}
.lf-website-badge svg{width:100%;height:100%;display:block}
`;

const SEAL_PATH =
  "M12 2l2.4 1.8 3-.2 1 2.8 2.5 1.7-1 2.8 1 2.8-2.5 1.7-1 2.8-3-.2L12 22l-2.4-1.8-3 .2-1-2.8-2.5-1.7 1-2.8-1-2.8 2.5-1.7 1-2.8 3 .2L12 2z|" +
  "m8.5 11.5-3 3-5-5";

function isUpstreamWebSession(): boolean {
  if (typeof window === "undefined") return false;
  const platform = (window as unknown as { linerElectron?: { platform?: string } })
    .linerElectron?.platform;
  if (platform !== "web") return false;
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return false;
    const s = JSON.parse(raw) as { accessToken?: unknown; refreshToken?: unknown };
    if (typeof s.accessToken !== "string" || typeof s.refreshToken !== "string") {
      return false;
    }
    if (!s.accessToken || !s.refreshToken) return false;
    return !s.accessToken.startsWith("at_") && !s.refreshToken.startsWith("rt_");
  } catch {
    return false;
  }
}

function makeBadge(size?: number): HTMLElement {
  const span = document.createElement("span");
  span.className = "lf-website-badge";
  span.setAttribute(BADGE_ATTR, "");
  span.setAttribute("data-tooltip", LABEL);
  span.setAttribute("aria-label", LABEL);
  span.setAttribute("role", "img");
  span.title = LABEL;
  if (size) {
    span.style.width = `${size}px`;
    span.style.height = `${size}px`;
    span.style.fontSize = `${size}px`;
  }
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2.2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  for (const d of SEAL_PATH.split("|")) {
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", d);
    svg.appendChild(path);
  }
  span.appendChild(svg);
  return span;
}

function injectIntoRow(row: HTMLElement, preferredSize?: number): void {
  if (row.querySelector(`[${BADGE_ATTR}]`)) return;
  const name = row.firstElementChild as HTMLElement | null;
  if (!name || name.hasAttribute(BADGE_ATTR)) return;
  const size = preferredSize ?? Math.round(parseFloat(getComputedStyle(name).fontSize) || 16);
  const badge = makeBadge(Math.max(15, Math.min(38, size)));
  name.insertAdjacentElement("afterend", badge);
}

function applyWebsiteUserBadge(): void {
  const doc = document;
  if (!isUpstreamWebSession()) {
    for (const badge of doc.querySelectorAll(`[${BADGE_ATTR}]`)) badge.remove();
    return;
  }
  // Settings -> Account tab + own profile card
  for (const row of doc.querySelectorAll("[data-badge-align]")) {
    injectIntoRow(row as HTMLElement);
  }
  // Settings sidebar footer: display-name span inside the user card
  for (const footer of doc.querySelectorAll("div.shrink-0.px-\\[10px\\]")) {
    const name = footer.querySelector(
      "span.truncate.text-body.leading-\\[16px\\].font-\\[500\\]",
    ) as HTMLElement | null;
    if (!name) continue;
    const row = name.parentElement;
    if (!row || row.querySelector(`[${BADGE_ATTR}]`)) continue;
    const badge = makeBadge(16);
    badge.style.fontSize = "13px";
    name.insertAdjacentElement("afterend", badge);
  }
}

export function installWebsiteUserBadge(): void {
  const style = document.createElement("style");
  style.setAttribute("data-liner-website-badge-css", "");
  style.textContent = BADGE_CSS;
  document.head.appendChild(style);
  applyWebsiteUserBadge();
  let pending = false;
  new MutationObserver(() => {
    if (pending) return;
    pending = true;
    setTimeout(() => { pending = false; applyWebsiteUserBadge(); }, 200);
  }).observe(document.body, { childList: true, subtree: true });
  window.addEventListener("auth:changed", applyWebsiteUserBadge);
  window.addEventListener("storage", applyWebsiteUserBadge);
  setInterval(applyWebsiteUserBadge, 1000);
}
