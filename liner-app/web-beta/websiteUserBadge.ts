/*
 * Website User + Liner Web Owner badges for the 0.2.20 beta web shell.
 *
 * Website User badge: port of commit ef64b94. Blue circle with a white check,
 * tooltipped "Website User", next to the display name for real Liner (upstream)
 * accounts signed in through the website port — platform "web" + a session that
 * is NOT website-minted (at_/rt_ tokens). Website-minted accounts (Discord,
 * guest, local email) and the desktop app never get it.
 *
 * Liner Web Owner badge: a white Liner logo mark next to the verified check,
 * tooltipped "Liner Web Owner", on the site owner's profile (@jayzeyluna /
 * JayJoice). Visible to EVERYONE on the website port — including when someone
 * searches the owner's name — and never on the desktop app.
 */

const SESSION_KEY = "liner_auth_session";
const LABEL = "Website User";
const OWNER_LABEL = "Liner Web Owner";
const BADGE_ATTR = "data-liner-website-badge";
const OWNER_ATTR = "data-liner-owner-badge";
const OWNER_HANDLE = "jayzeyluna";
const OWNER_NAMES = new Set(["jayjoice", `@${OWNER_HANDLE}`]);

const BADGE_CSS = `
.lf-website-badge,.lf-owner-badge{display:inline-flex;align-items:center;justify-content:center;flex:none;border-radius:999px;background:transparent;vertical-align:middle;line-height:1;cursor:help}
.lf-website-badge{color:#3b82f6}
.lf-owner-badge{color:#fff;filter:drop-shadow(0 1px 2px rgba(0,0,0,.45))}
.lf-website-badge svg,.lf-owner-badge svg{width:100%;height:100%;display:block}
`;

// Solid blue circle with a white check — the verified mark on artist headers.
const CHECK_PATH = "m8.4 12.3 2.4 2.4 4.8-5.2";
// The official Liner logo mark (liner-mark.svg), rendered in white.
const LINER_MARK_PATH =
  "M4 0C1.79086 0 0 1.79086 0 4V27.2081C0 30.2751 3.30951 32.201 5.97608 30.6859L13.9629 26.1478" +
  "C16.6295 24.6327 19.939 26.5587 19.939 29.6256V31C19.939 33.2091 21.7298 35 23.939 35H41" +
  "C43.2091 35 45 33.2091 45 31V27.5586C45 25.3494 43.2091 23.5586 41 23.5586H35.2783" +
  "C33.0691 23.5586 31.2783 21.7677 31.2783 19.5586V10.0519C31.2783 6.98497 27.9688 5.05899 25.3022 6.57411" +
  "L17.3153 11.1121C14.6488 12.6273 11.3393 10.7013 11.3393 7.63433V4C11.3393 1.79086 9.54843 0 7.33929 0H4Z";

function isWebPort(): boolean {
  if (typeof window === "undefined") return false;
  return (window as unknown as { linerElectron?: { platform?: string } })
    .linerElectron?.platform === "web";
}

function isUpstreamWebSession(): boolean {
  if (!isWebPort()) return false;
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

function circleCheckBadge(size: number): HTMLElement {
  const span = document.createElement("span");
  span.className = "lf-website-badge";
  span.setAttribute(BADGE_ATTR, "");
  span.setAttribute("data-tooltip", LABEL);
  span.setAttribute("aria-label", LABEL);
  span.setAttribute("role", "img");
  span.title = LABEL;
  span.style.width = `${size}px`;
  span.style.height = `${size}px`;
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  const circle = document.createElementNS(ns, "circle");
  circle.setAttribute("cx", "12");
  circle.setAttribute("cy", "12");
  circle.setAttribute("r", "11");
  circle.setAttribute("fill", "#3b82f6");
  svg.appendChild(circle);
  const check = document.createElementNS(ns, "path");
  check.setAttribute("d", CHECK_PATH);
  check.setAttribute("fill", "none");
  check.setAttribute("stroke", "#ffffff");
  check.setAttribute("stroke-width", "2.6");
  check.setAttribute("stroke-linecap", "round");
  check.setAttribute("stroke-linejoin", "round");
  svg.appendChild(check);
  span.appendChild(svg);
  return span;
}

function ownerBadge(size: number): HTMLElement {
  const span = document.createElement("span");
  span.className = "lf-owner-badge";
  span.setAttribute(OWNER_ATTR, "");
  span.setAttribute("data-tooltip", OWNER_LABEL);
  span.setAttribute("aria-label", OWNER_LABEL);
  span.setAttribute("role", "img");
  span.title = OWNER_LABEL;
  span.style.width = `${Math.round(size * 0.95)}px`;
  span.style.height = `${Math.round(size * 0.84)}px`;
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 45 35");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", LINER_MARK_PATH);
  path.setAttribute("fill", "#ffffff");
  svg.appendChild(path);
  span.appendChild(svg);
  return span;
}

function badgeSizeFor(name: HTMLElement, fallback = 18): number {
  const font = parseFloat(getComputedStyle(name).fontSize) || fallback;
  return Math.round(Math.max(15, Math.min(24, font * 0.48)));
}

/** Adds the owner badge right after the verified check (or after the name). */
function addOwnerBadgeAfter(anchor: HTMLElement, size: number): void {
  if (anchor.parentElement?.querySelector(`[${OWNER_ATTR}]`)) return;
  anchor.insertAdjacentElement("afterend", ownerBadge(size));
}

function isOwnerContext(el: HTMLElement): boolean {
  // Search a small enclosing container for the owner's handle/name so a
  // profile row in search results is recognized even from the handle alone.
  let node: HTMLElement | null = el;
  for (let depth = 0; node && depth < 4; depth++, node = node.parentElement) {
    const text = (node.textContent ?? "").toLowerCase();
    if (text.includes(`@${OWNER_HANDLE}`) || text.split(/\s+/).includes("jayjoice")) {
      return true;
    }
  }
  return false;
}

function injectIntoRow(row: HTMLElement): void {
  const name = row.firstElementChild as HTMLElement | null;
  if (!name || name.hasAttribute(BADGE_ATTR)) return;
  const size = badgeSizeFor(name, 28);
  const verified = circleCheckBadge(size);
  name.insertAdjacentElement("afterend", verified);
  if (isOwnerContext(row)) addOwnerBadgeAfter(verified, size);
}

function applyBadges(): void {
  const doc = document;
  const upstream = isUpstreamWebSession();
  const onWeb = isWebPort();

  // Remove badges that no longer qualify (sign-out, non-upstream session)
  for (const badge of doc.querySelectorAll(`[${BADGE_ATTR}]`)) {
    if (!upstream) badge.remove();
  }
  for (const badge of doc.querySelectorAll(`[${OWNER_ATTR}]`)) {
    if (!onWeb) badge.remove();
  }

  // 1) Settings -> Account tab + own profile card ([data-badge-align])
  if (upstream) {
    for (const row of doc.querySelectorAll("[data-badge-align]")) {
      injectIntoRow(row as HTMLElement);
    }
  }

  // 2) Settings sidebar footer
  for (const footer of doc.querySelectorAll("div.shrink-0.px-\\[10px\\]")) {
    const name = footer.querySelector(
      "span.truncate.text-body.leading-\\[16px\\].font-\\[500\\]",
    ) as HTMLElement | null;
    if (!name) continue;
    const row = name.parentElement;
    if (!row) continue;
    if (upstream && !row.querySelector(`[${BADGE_ATTR}]`)) {
      const verified = circleCheckBadge(15);
      name.insertAdjacentElement("afterend", verified);
    }
    const verified = row.querySelector(`[${BADGE_ATTR}]`) as HTMLElement | null;
    if (onWeb && isOwnerContext(footer) && verified && !row.querySelector(`[${OWNER_ATTR}]`)) {
      addOwnerBadgeAfter(verified, 15);
    }
  }

  // 3) Owner profile in search results / profile modal / other users' views.
  //    Match the exact owner display name or @jayzeyluna handle in small
  //    leaf-like elements, then place the white Liner mark after the name or
  //    after the verified badge (when signed in as owner).
  if (!onWeb) return;
  const candidates = Array.from(doc.querySelectorAll("span,h1,h2,h3,p,div"));
  for (const el of candidates) {
    if (el.querySelector(`[${OWNER_ATTR}]`)) continue;
    if (el.hasAttribute(OWNER_ATTR) || el.hasAttribute(BADGE_ATTR)) continue;
    const text = (el.textContent ?? "").trim();
    if (!OWNER_NAMES.has(text.toLowerCase())) continue;
    if (el.children.length > 2) continue;
    const parent = el.parentElement;
    if (!parent) continue;
    // The owner's name row: verified badge is a sibling (own views), otherwise
    // insert the white Liner mark directly after the name element.
    const verified = Array.from(parent.children).find((c) =>
      c.hasAttribute(BADGE_ATTR),
    ) as HTMLElement | undefined;
    addOwnerBadgeAfter(verified ?? el, badgeSizeFor(el, 20));
  }
}

export function installWebsiteUserBadge(): void {
  const style = document.createElement("style");
  style.setAttribute("data-liner-website-badge-css", "");
  style.textContent = BADGE_CSS;
  document.head.appendChild(style);
  applyBadges();
  let pending = false;
  new MutationObserver(() => {
    if (pending) return;
    pending = true;
    setTimeout(() => { pending = false; applyBadges(); }, 200);
  }).observe(document.body, { childList: true, subtree: true });
  window.addEventListener("auth:changed", applyBadges);
  window.addEventListener("storage", applyBadges);
  setInterval(applyBadges, 1000);
}
