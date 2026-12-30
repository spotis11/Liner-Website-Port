/*
 * Website User + Liner Web Owner badges for the 0.2.20 beta web shell.
 *
 * Website User: port of commit ef64b94 — solid blue circle + white check,
 * tooltipped "Website User", next to the display name for real Liner (upstream)
 * accounts on the website port (platform "web" + session NOT at_/rt_ minted).
 *
 * Liner Web Owner: white Liner logo mark next to the verified check, tooltipped
 * "Liner Web Owner", on the site owner's profile (@jayzeyluna / JayJoice).
 * Visible to EVERYONE on the website port — including search results and
 * profile modals — never on the desktop app.
 *
 * NexRouter Staff: teal Saturn mark right after the owner badge, tooltipped
 * "NexRouter Staff", same owner + web-only gating as the owner badge.
 *
 * Strictly ONE badge per target container; no broad text scanning.
 */

const SESSION_KEY = "liner_auth_session";
const LABEL = "Website User";
const OWNER_LABEL = "Liner Web Owner";
const STAFF_LABEL = "NexRouter Staff";
const BADGE_ATTR = "data-liner-website-badge";
const OWNER_ATTR = "data-liner-owner-badge";
const STAFF_ATTR = "data-liner-staff-badge";
const OWNER_HANDLE = "jayzeyluna";
const OWNER_NAME = "jayjoice";

const BADGE_CSS = `
.lf-website-badge,.lf-owner-badge,.lf-staff-badge{display:inline-flex;align-items:center;justify-content:center;flex:none;align-self:center;border-radius:999px;background:transparent;vertical-align:middle;line-height:1;cursor:help}
.lf-website-badge{color:#3b82f6}
.lf-owner-badge{color:#fff;filter:drop-shadow(0 1px 2px rgba(0,0,0,.45))}
.lf-staff-badge{filter:drop-shadow(0 1px 3px rgba(20,184,166,.45))}
.lf-website-badge svg,.lf-owner-badge svg,.lf-staff-badge svg{width:100%;height:100%;display:block}
`;

const CHECK_PATH = "m8.4 12.3 2.4 2.4 4.8-5.2";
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

function isOwnerText(text: string): boolean {
  const t = text.toLowerCase();
  return t.includes(`@${OWNER_HANDLE}`) || new RegExp(`\\b${OWNER_NAME}\\b`, "i").test(t);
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

let staffGradientSeq = 0;

/** Teal Saturn with a white ring — the NexRouter Staff mark, drawn to match
 *  the reference art: gradient planet (deep teal → bright green highlight),
 *  ring passing behind the planet and sweeping in front at the bottom. */
function staffBadge(size: number): HTMLElement {
  const span = document.createElement("span");
  span.className = "lf-staff-badge";
  span.setAttribute(STAFF_ATTR, "");
  span.setAttribute("data-tooltip", STAFF_LABEL);
  span.setAttribute("aria-label", STAFF_LABEL);
  span.setAttribute("role", "img");
  span.title = STAFF_LABEL;
  span.style.width = `${size}px`;
  span.style.height = `${size}px`;
  const ns = "http://www.w3.org/2000/svg";
  const gradId = `lf-staff-grad-${++staffGradientSeq}`;
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");

  const defs = document.createElementNS(ns, "defs");
  const grad = document.createElementNS(ns, "linearGradient");
  grad.setAttribute("id", gradId);
  grad.setAttribute("x1", "0");
  grad.setAttribute("y1", "1");
  grad.setAttribute("x2", "1");
  grad.setAttribute("y2", "0");
  for (const [offset, color] of [
    ["0%", "#0d9488"],
    ["45%", "#14b8a6"],
    ["75%", "#2dd4bf"],
    ["100%", "#bef264"],
  ] as const) {
    const stop = document.createElementNS(ns, "stop");
    stop.setAttribute("offset", offset);
    stop.setAttribute("stop-color", color);
    grad.appendChild(stop);
  }
  defs.appendChild(grad);
  svg.appendChild(defs);

  const ringGroup = (front: boolean): SVGGElement => {
    const g = document.createElementNS(ns, "g");
    g.setAttribute("transform", "rotate(-18 12 12)");
    if (front) {
      const arc = document.createElementNS(ns, "path");
      arc.setAttribute("d", "M1.5 12 A10.5 3.2 0 0 0 22.5 12");
      arc.setAttribute("fill", "none");
      arc.setAttribute("stroke", "#ffffff");
      arc.setAttribute("stroke-width", "1.7");
      g.appendChild(arc);
    } else {
      const ellipse = document.createElementNS(ns, "ellipse");
      ellipse.setAttribute("cx", "12");
      ellipse.setAttribute("cy", "12");
      ellipse.setAttribute("rx", "10.5");
      ellipse.setAttribute("ry", "3.2");
      ellipse.setAttribute("fill", "none");
      ellipse.setAttribute("stroke", "#ffffff");
      ellipse.setAttribute("stroke-width", "1.7");
      g.appendChild(ellipse);
    }
    return g;
  };

  svg.appendChild(ringGroup(false)); // ring behind the planet
  const planet = document.createElementNS(ns, "circle");
  planet.setAttribute("cx", "12");
  planet.setAttribute("cy", "12");
  planet.setAttribute("r", "6.6");
  planet.setAttribute("fill", `url(#${gradId})`);
  svg.appendChild(planet);
  svg.appendChild(ringGroup(true)); // ring sweeping in front at the bottom
  span.appendChild(svg);
  return span;
}

function badgeSizeFor(name: HTMLElement, fallback = 18): number {
  const font = parseFloat(getComputedStyle(name).fontSize) || fallback;
  return Math.round(Math.max(15, Math.min(24, font * 0.48)));
}

/** Keeps at most one owner badge in `container`, after `anchor`.
 *  Returns the badge element so callers can chain the staff badge after it. */
function setOwnerBadge(container: HTMLElement, anchor: HTMLElement, size: number): HTMLElement {
  const existing = Array.from(container.querySelectorAll(`[${OWNER_ATTR}]`));
  if (existing.length) {
    // drop duplicates, keep the first
    for (const extra of existing.slice(1)) extra.remove();
    return existing[0] as HTMLElement;
  }
  const badge = ownerBadge(size);
  anchor.insertAdjacentElement("afterend", badge);
  return badge;
}

/** Keeps at most one NexRouter Staff (Saturn) badge in `container`, after `anchor`. */
function setStaffBadge(container: HTMLElement, anchor: HTMLElement, size: number): void {
  const existing = Array.from(container.querySelectorAll(`[${STAFF_ATTR}]`));
  if (existing.length) {
    for (const extra of existing.slice(1)) extra.remove();
    return;
  }
  anchor.insertAdjacentElement("afterend", staffBadge(size));
}

/** Keeps at most one verified badge in `container`, after `name`. */
function setVerifiedBadge(container: HTMLElement, name: HTMLElement, size: number): boolean {
  const existing = Array.from(container.querySelectorAll(`[${BADGE_ATTR}]`));
  if (existing.length) {
    for (const extra of existing.slice(1)) extra.remove();
    return false;
  }
  name.insertAdjacentElement("afterend", circleCheckBadge(size));
  return true;
}

function applyBadges(): void {
  const doc = document;
  const upstream = isUpstreamWebSession();
  const onWeb = isWebPort();

  // Only remove badges when they no longer qualify — never remove-and-reinsert
  // on every pass (that would feed the MutationObserver loop).
  if (!upstream) {
    for (const badge of Array.from(doc.querySelectorAll(`[${BADGE_ATTR}]`))) badge.remove();
  }
  if (!onWeb) {
    for (const badge of Array.from(doc.querySelectorAll(`[${OWNER_ATTR}]`))) badge.remove();
    for (const badge of Array.from(doc.querySelectorAll(`[${STAFF_ATTR}]`))) badge.remove();
    return;
  }

  // 1) Settings -> Account tab + own profile card + any profile-card header
  for (const row of Array.from(doc.querySelectorAll("[data-badge-align]"))) {
    const r = row as HTMLElement;
    const name = r.firstElementChild as HTMLElement | null;
    if (!name) continue;
    const size = badgeSizeFor(name, 28);
    let anchor = name;
    if (upstream) {
      setVerifiedBadge(r, name, size);
      anchor = r.querySelector(`[${BADGE_ATTR}]`) as HTMLElement ?? name;
    }
    if (isOwnerText(r.parentElement?.textContent ?? r.textContent ?? "")) {
      const owner = setOwnerBadge(r, anchor, size);
      setStaffBadge(r, owner, size);
    }
  }

  // 2) Settings sidebar footer — the name lives in a flex-COLUMN, so badges
  //    must go in an inline-flex wrapper next to the name, not after it
  //    (inserting afterend inside the column stacks them BELOW the name).
  for (const footer of Array.from(doc.querySelectorAll("div.shrink-0.px-\\[10px\\]"))) {
    const name = footer.querySelector(
      "span.truncate.text-body.leading-\\[16px\\].font-\\[500\\]",
    ) as HTMLElement | null;
    if (!name) continue;
    const column = name.parentElement;
    if (!column) continue;
    let row = column;
    if (!name.parentElement?.hasAttribute("data-liner-badge-row")) {
      const wrapper = doc.createElement("span");
      wrapper.setAttribute("data-liner-badge-row", "");
      wrapper.style.display = "inline-flex";
      wrapper.style.alignItems = "center";
      wrapper.style.gap = "5px";
      wrapper.style.minWidth = "0";
      name.insertAdjacentElement("beforebegin", wrapper);
      wrapper.appendChild(name);
      row = wrapper;
    }
    let anchor = name;
    if (upstream) {
      setVerifiedBadge(row, name, 15);
      anchor = row.querySelector(`[${BADGE_ATTR}]`) as HTMLElement ?? name;
    }
    if (isOwnerText(footer.textContent ?? "")) {
      const owner = setOwnerBadge(row, anchor, 15);
      setStaffBadge(row, owner, 15);
    }
  }

  // 3) Profile modal name row: the exact flex row holding the display name
  //    (span.flex.min-w-0.items-center.gap-1.5) — one row per modal.
  for (const modalRow of Array.from(doc.querySelectorAll("span.flex.min-w-0.items-center.gap-1\\.5"))) {
    const r = modalRow as HTMLElement;
    const name = r.firstElementChild as HTMLElement | null;
    if (!name || name.hasAttribute(BADGE_ATTR)) continue;
    if (!isOwnerText(r.textContent ?? "") && !isOwnerText(r.parentElement?.textContent ?? "")) continue;
    const verified = r.querySelector(`[${BADGE_ATTR}]`) as HTMLElement | null;
    const owner = setOwnerBadge(r, verified ?? name, badgeSizeFor(name, 19));
    setStaffBadge(r, owner, badgeSizeFor(name, 19));
  }

  // 4) Search results: the generic result title <h3> (title attr or exact text)
  for (const h3 of Array.from(doc.querySelectorAll("h3"))) {
    const el = h3 as HTMLElement;
    const text = (el.textContent ?? "").trim();
    const title = el.getAttribute("title") ?? "";
    if (text.toLowerCase() !== OWNER_NAME && title.toLowerCase() !== OWNER_NAME) continue;
    const row = el.parentElement;
    if (!row) continue;
    if (!row.querySelector("p")) continue;
    const verified = row.querySelector(`[${BADGE_ATTR}]`) as HTMLElement | null;
    const owner = setOwnerBadge(row, verified ?? el, badgeSizeFor(el, 18));
    setStaffBadge(row, owner, badgeSizeFor(el, 18));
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
    setTimeout(() => { pending = false; applyBadges(); }, 250);
  }).observe(document.body, { childList: true, subtree: true });
  window.addEventListener("auth:changed", applyBadges);
  window.addEventListener("storage", applyBadges);
  setInterval(applyBadges, 1500);
}
