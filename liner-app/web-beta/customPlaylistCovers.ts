/*
 * Custom playlist covers for the 0.2.20 beta web shell.
 *
 * Restores the classic fan UI's custom playlist pictures (except Liked Songs).
 * Covers live in IndexedDB `liner_custom_covers_v1` / store `covers`, keyed by
 * playlist id — the SAME database and schema as the older classic UI, so
 * previously picked covers carry over. Images are center-cropped to 600x600
 * JPEG; animated GIFs keep their bytes untouched so they still animate.
 *
 * Covers also sync to the server (/v1/playlist-covers, per account) so a
 * cover picked in one browser appears when the same account signs in
 * anywhere else. IndexedDB stays the instant/offline cache; the server copy
 * (newer updatedAt wins) backfills fresh browsers.
 */

const DB_NAME = "liner_custom_covers_v1";
const DB_VERSION = 1;
const STORE = "covers";
const COVER_SIZE = 600;
export const CHANGE_EVENT = "custom-covers:changed";

interface CoverRecord { id: string; blob: Blob; updatedAt: number }

let dbPromise: Promise<IDBDatabase> | null = null;
const urlCache = new Map<string, string>(); // playlist id -> object URL
const urlUpdatedAt = new Map<string, number>(); // playlist id -> record updatedAt behind the URL

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
  return dbPromise;
}

function reqPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
  });
}

function notify(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Loads all stored custom covers into the object-URL cache. */
export async function loadCustomCovers(): Promise<Map<string, string>> {
  try {
    const db = await openDb();
    const rows = await reqPromise(db.transaction(STORE, "readonly").objectStore(STORE).getAll() as IDBRequest<CoverRecord[]>);
    for (const [id, url] of [...urlCache]) {
      if (!rows.some((r) => r.id === id)) {
        URL.revokeObjectURL(url);
        urlCache.delete(id);
        urlUpdatedAt.delete(id);
      }
    }
    for (const row of rows) {
      if (!row.blob) continue;
      // Rebuild the object URL when the stored blob changed underneath us
      // (server sync import) — keeping the stale URL would show the old cover.
      if (urlCache.has(row.id) && urlUpdatedAt.get(row.id) === row.updatedAt) continue;
      const prev = urlCache.get(row.id);
      if (prev) URL.revokeObjectURL(prev);
      urlCache.set(row.id, URL.createObjectURL(row.blob));
      urlUpdatedAt.set(row.id, row.updatedAt);
    }
  } catch { /* private mode / no IDB */ }
  return urlCache;
}

async function getCoverRecord(id: string): Promise<CoverRecord | null> {
  const db = await openDb();
  const row = await reqPromise(db.transaction(STORE, "readonly").objectStore(STORE).get(id) as IDBRequest<CoverRecord | undefined>);
  return row ?? null;
}

async function putCoverRecord(id: string, blob: Blob, updatedAt: number): Promise<void> {
  const db = await openDb();
  await reqPromise(db.transaction(STORE, "readwrite").objectStore(STORE).put({ id, blob, updatedAt }));
  const prev = urlCache.get(id);
  if (prev) URL.revokeObjectURL(prev);
  urlCache.set(id, URL.createObjectURL(blob));
  urlUpdatedAt.set(id, updatedAt);
}

// --- server sync (/v1/playlist-covers) --------------------------------------

const SESSION_KEY = "liner_auth_session";

function sessionToken(): string | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { accessToken?: unknown };
    return typeof parsed?.accessToken === "string" && parsed.accessToken
      ? parsed.accessToken
      : null;
  } catch {
    return null;
  }
}

function pushCoverToServer(id: string, blob: Blob): void {
  const token = sessionToken();
  if (!token || typeof fetch === "undefined") return;
  void fetch(`/v1/playlist-covers/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { authorization: `Bearer ${token}`, "content-type": blob.type || "image/jpeg" },
    body: blob,
  }).catch(() => undefined);
}

function pushCoverRemoval(id: string): void {
  const token = sessionToken();
  if (!token || typeof fetch === "undefined") return;
  void fetch(`/v1/playlist-covers/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: { authorization: `Bearer ${token}` },
  }).catch(() => undefined);
}

/** Pull this account's server covers into IndexedDB (newer server copy wins). */
export async function syncCustomCoversFromServer(): Promise<void> {
  const token = sessionToken();
  if (!token || typeof fetch === "undefined") return;
  try {
    const res = await fetch("/v1/playlist-covers", {
      headers: { authorization: `Bearer ${token}` },
    });
    if (!res.ok) return;
    const data = (await res.json().catch(() => null)) as {
      covers?: Record<string, { dataUrl?: unknown; updatedAt?: unknown }>;
    } | null;
    const covers = data?.covers;
    if (!covers || typeof covers !== "object") return;
    // Migrate covers picked before server sync existed: anything local the
    // server does not know yet gets uploaded once, so it follows the account.
    try {
      const db = await openDb();
      const locals = await reqPromise(
        db.transaction(STORE, "readonly").objectStore(STORE).getAll() as IDBRequest<CoverRecord[]>,
      );
      for (const row of locals) {
        if (row.blob && !covers[row.id]) pushCoverToServer(row.id, row.blob);
      }
    } catch { /* local migration is best-effort */ }
    let changed = false;
    for (const [id, entry] of Object.entries(covers)) {
      const dataUrl = entry?.dataUrl;
      const serverUpdatedAt = Number(entry?.updatedAt) || 0;
      if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:")) continue;
      let localUpdatedAt = 0;
      try {
        const local = await getCoverRecord(id);
        localUpdatedAt = local?.updatedAt ?? 0;
      } catch { /* treat as missing */ }
      if (localUpdatedAt >= serverUpdatedAt && serverUpdatedAt > 0) continue;
      try {
        const blob = await (await fetch(dataUrl)).blob();
        await putCoverRecord(id, blob, serverUpdatedAt || Date.now());
        changed = true;
      } catch { /* keep whatever is local */ }
    }
    if (changed) notify();
  } catch { /* offline / signed out — local covers still apply */ }
}

export async function setCustomCover(id: string, blob: Blob): Promise<void> {
  await putCoverRecord(id, blob, Date.now());
  notify();
  pushCoverToServer(id, blob);
}

export async function removeCustomCover(id: string): Promise<void> {
  const db = await openDb();
  await reqPromise(db.transaction(STORE, "readwrite").objectStore(STORE).delete(id));
  const prev = urlCache.get(id);
  if (prev) URL.revokeObjectURL(prev);
  urlCache.delete(id);
  urlUpdatedAt.delete(id);
  notify();
  pushCoverRemoval(id);
}

/** Detects animated GIFs by header + Graphic Control Extension count. */
export async function isAnimatedGif(blob: Blob): Promise<boolean> {
  const head = new Uint8Array(await blob.slice(0, 4096).arrayBuffer());
  const sig = String.fromCharCode(...head.slice(0, 6));
  if (sig !== "GIF89a" && sig !== "GIF87a") return false;
  let frames = 0;
  for (let i = 0; i < head.length - 1; i++) {
    if (head[i] === 0x21 && head[i + 1] === 0xf9) frames += 1;
  }
  return frames >= 2;
}

async function loadBitmap(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
    } catch { /* fall through */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("image decode failed"));
      img.src = url;
    });
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}

export async function fileToSquareCoverBlob(file: Blob): Promise<Blob> {
  if (await isAnimatedGif(file)) return file;
  const bitmap = await loadBitmap(file);
  try {
    const w = "width" in bitmap ? bitmap.width : bitmap.naturalWidth;
    const h = "height" in bitmap ? bitmap.height : bitmap.naturalHeight;
    const side = Math.min(w, h);
    const sx = (w - side) / 2;
    const sy = (h - side) / 2;
    const canvas = document.createElement("canvas");
    canvas.width = COVER_SIZE;
    canvas.height = COVER_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas 2d unavailable");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, COVER_SIZE, COVER_SIZE);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), "image/jpeg", 0.86));
    if (!blob) throw new Error("canvas encode failed");
    return blob;
  } finally {
    if ("close" in bitmap) (bitmap as ImageBitmap).close();
  }
}

// ---------------------------------------------------------------------------
// DOM integration — library grid cards, playlist page hero, sidebar thumbnails
// ---------------------------------------------------------------------------

const ORIG_SRC = new WeakMap<HTMLImageElement, string>();
const ICON_CAMERA =
  "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z|M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.2.6.77 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.74 0-1.31.4-1.51 1z";

const COVER_CSS = `
.lf-cover-ctl{position:absolute;right:6px;bottom:6px;z-index:25;display:flex;gap:4px;opacity:0;transition:opacity .15s}
.group:hover .lf-cover-ctl,.lf-cover-ctl:hover,.lf-cover-ctl.lf-always{opacity:1}
.lf-cover-btn{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border:0;border-radius:8px;background:rgba(0,0,0,.72);color:#fff;cursor:pointer;backdrop-filter:blur(4px);box-shadow:0 2px 8px rgba(0,0,0,.35)}
.lf-cover-btn:hover{background:rgba(0,0,0,.9)}
.lf-cover-btn svg{width:14px;height:14px}
.lf-cover-hero{position:relative}
.lf-cover-overlay{position:absolute;inset:0;z-index:30;display:flex;align-items:center;justify-content:center;gap:8px;border-radius:inherit;background:rgba(0,0,0,.45);opacity:0;transition:opacity .15s;color:#fff;font:500 12px/1 Montserrat,Inter,system-ui,sans-serif}
.lf-cover-hero:hover .lf-cover-overlay,.lf-cover-overlay:focus-within{opacity:1}
.lf-cover-overlay .lf-cover-btn{width:auto;height:32px;padding:0 10px;gap:6px;font:500 12px/1 Montserrat,Inter,system-ui,sans-serif}
`;

function icon(paths: string): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  for (const p of paths.split("|")) {
    const path = doc.createElementNS(ns, "path");
    path.setAttribute("d", p);
    svg.appendChild(path);
  }
  return svg;
}

const doc = document;
let fileInput: HTMLInputElement | null = null;
let pendingId: string | null = null;

function openPicker(id: string): void {
  pendingId = id;
  if (!fileInput) {
    fileInput = doc.createElement("input");
    fileInput.type = "file";
    fileInput.accept = "image/*";
    fileInput.style.display = "none";
    fileInput.addEventListener("change", async () => {
      const file = fileInput?.files?.[0];
      const target = pendingId;
      pendingId = null;
      if (fileInput) fileInput.value = "";
      if (!file || !target) return;
      try {
        await setCustomCover(target, await fileToSquareCoverBlob(file));
      } catch (err) {
        console.warn("[liner] custom playlist cover failed:", err);
      }
    });
    doc.body.appendChild(fileInput);
  }
  fileInput.click();
}

function applyToImage(img: HTMLImageElement, id: string): void {
  const url = urlCache.get(id);
  if (url) {
    if (!ORIG_SRC.has(img)) ORIG_SRC.set(img, img.getAttribute("src") ?? "");
    if (img.getAttribute("src") !== url) img.setAttribute("src", url);
  } else {
    const orig = ORIG_SRC.get(img);
    if (orig !== undefined && img.getAttribute("src") !== orig) img.setAttribute("src", orig);
  }
}

/** Applies a custom cover to a card's cover box, including multi-image collages. */
function applyToBox(box: HTMLElement, id: string): void {
  const url = urlCache.get(id);
  const imgs = Array.from(box.querySelectorAll("img:not([data-liner-custom-overlay])")) as HTMLImageElement[];
  const overlay = box.querySelector("img[data-liner-custom-overlay]") as HTMLImageElement | null;
  const collage = imgs.length > 1;
  // Fully replace: with a custom cover every cell image gets it (and the grid
  // is hidden below); without one every cell restores its original artwork.
  for (const img of imgs) applyToImage(img, id);
  // Hide the multi-image collage grid itself when a custom cover exists:
  // React re-renders can wipe an appended overlay node, but hiding the grid
  // on every pass makes the custom cover stick fully inside the playlist.
  const grid = box.querySelector("div.grid") as HTMLElement | null;
  if (grid && collage) grid.style.display = url ? "none" : "";
  if (url && (collage || imgs.length === 0)) {
    // Cover the whole 2x2 collage (or empty placeholder) with one custom image
    const ov = overlay ?? doc.createElement("img");
    ov.setAttribute("data-liner-custom-overlay", "");
    ov.className = "absolute inset-0 z-[1] h-full w-full object-cover";
    if (ov.getAttribute("src") !== url) ov.setAttribute("src", url);
    if (!overlay) box.appendChild(ov);
  } else if (overlay) {
    overlay.remove();
  }
}

/**
 * Finds the artwork container inside a playlist link/card. The first <img>'s
 * parent is often just one collage CELL (sidebar 40px thumbs render a 2x2
 * grid) — swapping only that cell leaves the rest of the artwork original.
 * So climb to the collage grid's container (or the fixed-size/aspect box).
 */
function findCoverBox(a: HTMLElement): HTMLElement | null {
  const aspect = a.querySelector("div.aspect-square") as HTMLElement | null;
  const img = a.querySelector("img");
  if (!img) return aspect;
  let node: HTMLElement | null = img.parentElement;
  while (node && node !== a) {
    const cls = typeof node.className === "string" ? node.className : "";
    if (cls.includes("grid-cols-2") && node.parentElement) {
      return node.parentElement as HTMLElement;
    }
    if (
      cls.includes("overflow-hidden") &&
      (cls.includes("h-[40px]") ||
        cls.includes("w-[40px]") ||
        cls.includes("h-[140px]") ||
        cls.includes("w-[140px]"))
    ) {
      return node;
    }
    node = node.parentElement;
  }
  return aspect ?? img.parentElement;
}

function playlistIdFromHref(href: string | null): string | null {
  if (!href) return null;
  const idx = href.indexOf("playlist?id=");
  if (idx < 0) return null;
  const id = new URLSearchParams(href.slice(idx + "playlist?".length)).get("id");
  return id ? id.trim() || null : null;
}

function excluded(id: string, cardText: string): boolean {
  if (id === "likes" || id === "cached" || id === "local") return true;
  return /liked songs|on this device/i.test(cardText);
}

function ensureControls(box: HTMLElement, id: string, always = false): void {
  const key = `lf-cover-ctl-${id}`;
  // Controls are attached to the cover box and keyed by id so React re-renders
  // (which replace only inner nodes or the box) don't leave duplicates.
  const existing = box.querySelector(`[data-liner-cover-key="${key}"]`);
  if (existing) {
    existing.classList.toggle("lf-always", always);
    return;
  }
  const ctl = doc.createElement("div");
  ctl.className = always ? "lf-cover-ctl lf-always" : "lf-cover-ctl";
  ctl.setAttribute("data-liner-cover-key", key);
  const pick = doc.createElement("button");
  pick.type = "button";
  pick.className = "lf-cover-btn";
  pick.title = "Change playlist cover";
  pick.setAttribute("aria-label", "Change playlist cover");
  pick.appendChild(icon(ICON_CAMERA));
  pick.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    openPicker(id);
  });
  ctl.appendChild(pick);
  if (urlCache.has(id)) {
    const clear = doc.createElement("button");
    clear.type = "button";
    clear.className = "lf-cover-btn";
    clear.title = "Remove custom cover";
    clear.setAttribute("aria-label", "Remove custom cover");
    clear.textContent = "✕";
    clear.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      void removeCustomCover(id);
    });
    ctl.appendChild(clear);
  }
  box.appendChild(ctl);
}

/** Hover overlay on the playlist hero artwork: change/remove cover. */
function ensureHeroOverlay(box: HTMLElement, id: string): void {
  box.classList.add("lf-cover-hero");
  const key = `lf-cover-overlay-${id}`;
  if (box.querySelector(`[data-liner-cover-overlay-key="${key}"]`)) return;
  // drop any stale overlay for a different playlist in this box
  for (const stale of box.querySelectorAll("[data-liner-cover-overlay-key]")) stale.remove();

  const overlay = doc.createElement("div");
  overlay.className = "lf-cover-overlay";
  overlay.setAttribute("data-liner-cover-overlay-key", key);
  const pick = doc.createElement("button");
  pick.type = "button";
  pick.className = "lf-cover-btn";
  pick.title = "Change playlist cover";
  pick.setAttribute("aria-label", "Change playlist cover");
  pick.appendChild(icon(ICON_CAMERA));
  const label = doc.createElement("span");
  label.textContent = "Change cover";
  pick.appendChild(label);
  pick.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    openPicker(id);
  });
  overlay.appendChild(pick);
  if (urlCache.has(id)) {
    const clear = doc.createElement("button");
    clear.type = "button";
    clear.className = "lf-cover-btn";
    clear.title = "Remove custom cover";
    clear.setAttribute("aria-label", "Remove custom cover");
    clear.textContent = "✕";
    clear.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      void removeCustomCover(id);
    });
    overlay.appendChild(clear);
  }
  box.appendChild(overlay);
}

function insideSidebar(el: HTMLElement): boolean {
  let node: HTMLElement | null = el;
  while (node) {
    if (node.tagName === "ASIDE" || node.tagName === "NAV") return true;
    node = node.parentElement;
  }
  return false;
}

function removeStaleControls(): void {
  for (const ov of doc.querySelectorAll("[data-liner-cover-overlay-key]")) {
    const key = ov.getAttribute("data-liner-cover-overlay-key") ?? "";
    const id = key.replace(/^lf-cover-overlay-/, "");
    const parent = ov.parentElement;
    if (!parent || !parent.isConnected || (urlCache.has(id) ? ov.children.length !== 2 : ov.children.length !== 1)) {
      ov.remove();
    }
  }
  // Change-cover controls exist only on the Library grid page: prune them
  // everywhere else (sidebar rail, playlist page — stale nodes survive SPA
  // navigation otherwise).
  const here = `${location.hash}${location.search}`;
  const inLibraryGridHere =
    here.includes("/library") && !here.includes("/library/playlist");
  for (const ctl of doc.querySelectorAll(".lf-cover-ctl")) {
    const key = ctl.getAttribute("data-liner-cover-key") ?? "";
    const id = key.replace(/^lf-cover-ctl-/, "");
    const parent = ctl.parentElement;
    if (
      !parent ||
      !parent.isConnected ||
      insideSidebar(parent) ||
      !inLibraryGridHere ||
      (urlCache.has(id) ? ctl.children.length !== 2 : ctl.children.length !== 1)
    ) {
      ctl.remove();
    }
  }
}

/** Runs one DOM pass; cheap enough for MutationObserver + interval. */
export function applyCustomPlaylistCovers(): void {
  // 1) Playlist cards everywhere (Library grid, sidebar rail, search):
  //    the custom cover DISPLAYS in all of them, but change-cover controls
  //    appear only on the Library page itself — never in the sidebar.
  for (const link of doc.querySelectorAll('a[href*="playlist?id="]')) {
    const a = link as HTMLAnchorElement;
    const id = playlistIdFromHref(a.getAttribute("href"));
    if (!id) continue;
    const text = (a.textContent ?? "").trim();
    if (excluded(id, text)) continue;
    const box = findCoverBox(a);
    if (!box) continue;
    applyToBox(box, id);
    const routeNow = `${location.hash}${location.search}`;
    const inLibraryGrid =
      routeNow.includes("/library") && !routeNow.includes("/library/playlist");
    if (
      inLibraryGrid &&
      !insideSidebar(a) &&
      (a.closest(".group") || box.classList.contains("aspect-square"))
    ) {
      ensureControls(box, id);
    }
  }

  // 2) Playlist page hero (hash or search route) — the 0.2.20 beta renders a
  // 2x2 collage grid (grid-cols-2 + gap-[1.5px]) or a single 280px artwork
  const route = `${location.hash}${location.search}`;
  const pageId = playlistIdFromHref(route);
  if (pageId && !excluded(pageId, "")) {
    let heroBox: HTMLElement | null = null;
    // Preferred: the playlist hero artwork box (fixed 140px square in the
    // hero component). Picking the FIRST gap-[1.5px] collage in the document
    // instead can land on an unrelated card and leave the real hero untouched.
    for (const el of doc.querySelectorAll("div")) {
      const cls = el.className || "";
      if (cls.includes("h-[140px]") && cls.includes("w-[140px]") && el.querySelector("img")) {
        heroBox = el as HTMLElement;
        break;
      }
    }
    if (!heroBox) {
      // Next: the LARGEST collage-style grid (>= 100px, outside the sidebar).
      let bestArea = 0;
      for (const grid of doc.querySelectorAll("div.grid.grid-cols-2")) {
        if (!(grid.className || "").includes("gap-[1.5px]") || !grid.querySelector("img")) continue;
        if (insideSidebar(grid as HTMLElement)) continue;
        const rect = typeof grid.getBoundingClientRect === "function" ? grid.getBoundingClientRect() : null;
        const area = rect ? rect.width * rect.height : 0;
        if (rect && rect.width >= 100 && area > bestArea) {
          bestArea = area;
          heroBox = grid.parentElement ?? (grid as HTMLElement);
        }
      }
    }
    if (!heroBox) {
      // Last grid resort: first collage grid outside the sidebar.
      for (const grid of doc.querySelectorAll("div.grid.grid-cols-2")) {
        if (
          (grid.className || "").includes("gap-[1.5px]") &&
          grid.querySelector("img") &&
          !insideSidebar(grid as HTMLElement)
        ) {
          heroBox = grid.parentElement ?? (grid as HTMLElement);
          break;
        }
      }
    }
    if (!heroBox) {
      // single-artwork hero: <img sizes="280px"> or largest square > 100px
      let best = 0;
      for (const img of doc.querySelectorAll("img")) {
        if (img.closest('a[href*="playlist?id="]')) continue;
        const rect = img.getBoundingClientRect();
        if (
          rect.width >= 100 &&
          Math.abs(rect.width - rect.height) < 48 &&
          rect.width * rect.height > best
        ) {
          best = rect.width * rect.height;
          heroBox = img.parentElement;
        }
      }
    }
    if (heroBox) {
      applyToBox(heroBox, pageId);
      ensureHeroOverlay(heroBox, pageId);
    }
  }

  // NOTE: sidebar thumbnails DISPLAY the custom cover (section 1 above) but
  // never get change-cover controls — those live on the Library grid and the
  // playlist hero only.

  removeStaleControls();
}

export function installCustomPlaylistCovers(): void {
  const style = doc.createElement("style");
  style.setAttribute("data-liner-cover-css", "");
  style.textContent = COVER_CSS;
  doc.head.appendChild(style);
  void loadCustomCovers().then(applyCustomPlaylistCovers);
  // Backfill covers picked on other browsers/devices, then re-pull whenever
  // the session changes (sign-in in this browser starts with an empty IDB).
  void syncCustomCoversFromServer().then(() => {
    void loadCustomCovers().then(applyCustomPlaylistCovers);
  });
  window.addEventListener("auth:changed", () => {
    void syncCustomCoversFromServer().then(() => {
      void loadCustomCovers().then(applyCustomPlaylistCovers);
    });
  });
  window.addEventListener(CHANGE_EVENT, () => {
    void loadCustomCovers().then(applyCustomPlaylistCovers);
  });
  window.addEventListener("hashchange", applyCustomPlaylistCovers);
  window.addEventListener("popstate", applyCustomPlaylistCovers);
  let pending = false;
  new MutationObserver(() => {
    if (pending) return;
    pending = true;
    setTimeout(() => { pending = false; applyCustomPlaylistCovers(); }, 250);
  }).observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["src", "href"] });
  setInterval(applyCustomPlaylistCovers, 1500);
}
