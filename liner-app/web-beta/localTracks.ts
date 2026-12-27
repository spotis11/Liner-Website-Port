// Browser implementation of the desktop localTracks* bridge.
//
// The 0.2.20 renderer's "On this device" library calls window.linerElectron
// .localTracksPick / localTracksImport / localTracksList / localTracksRemove /
// localTracksRemoveAll / localTracksUsage, then plays tracks through
// liner-local://audio/<id> and liner-local://cover/<id>. Electron resolves
// those through a registered custom protocol; a browser cannot. This module
// stores picked files in IndexedDB, serves liner-local:// via fetch (with Range
// support), and hands out blob: URLs for <audio> and <img> elements.

export interface LocalTrackRecord {
  id: string;
  title: string;
  artist: string;
  durationMs: number;
  addedAt: number;
  coverFile?: boolean;
}

interface StoredLocalFile extends LocalTrackRecord {
  blob: Blob;
}

const DB_NAME = "liner_local_tracks_v1";
const STORE = "files";

const pendingFiles = new Map<string, File>();
const blobCache = new Map<string, Blob>();
const objectUrls = new Map<string, string>();
let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
  return dbPromise;
}

function tx<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = run(t.objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
      }),
  );
}

function stripBlob(record: StoredLocalFile): LocalTrackRecord {
  return {
    id: record.id,
    title: record.title,
    artist: record.artist,
    durationMs: record.durationMs,
    addedAt: record.addedAt,
    ...(record.coverFile ? { coverFile: true } : {}),
  };
}

function parseName(fileName: string): { title: string; artist: string } {
  const base = fileName.replace(/\.[^.]+$/, "").replace(/_/g, " ").trim() || fileName;
  const dash = base.split(/\s+-\s+/);
  if (dash.length >= 2) {
    const artist = dash[0].trim();
    const title = dash.slice(1).join(" - ").trim();
    if (artist && title) return { title, artist };
  }
  return { title: base, artist: "Local file" };
}

function probeDuration(blob: Blob): Promise<number> {
  return new Promise((resolve) => {
    try {
      const audio = document.createElement("audio");
      const url = URL.createObjectURL(blob);
      let done = false;
      const finish = (ms: number) => {
        if (done) return;
        done = true;
        URL.revokeObjectURL(url);
        audio.removeAttribute("src");
        audio.load();
        resolve(Number.isFinite(ms) && ms > 0 ? Math.round(ms) : 0);
      };
      audio.preload = "metadata";
      audio.onloadedmetadata = () => finish(audio.duration * 1000);
      audio.onerror = () => finish(0);
      audio.src = url;
      setTimeout(() => finish(0), 6000);
    } catch {
      resolve(0);
    }
  });
}

/** Opens the browser's file picker and returns synthetic paths for import. */
export function pickLocalFiles(): Promise<string[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.accept = "audio/*,.mp3,.flac,.m4a,.ogg,.opus,.wav,.aac";
    input.style.display = "none";
    const finish = (paths: string[]) => {
      input.remove();
      resolve(paths);
    };
    input.addEventListener(
      "change",
      () => {
        const files = Array.from(input.files ?? []);
        const paths: string[] = [];
        for (let i = 0; i < files.length; i++) {
          const key = `${files[i].name}::${Date.now()}::${i}`;
          pendingFiles.set(key, files[i]);
          paths.push(key);
        }
        finish(paths);
      },
      { once: true },
    );
    input.addEventListener("cancel", () => finish([]), { once: true });
    document.body.appendChild(input);
    try {
      input.click();
    } catch {
      finish([]);
    }
  });
}

/** Stores picked files in IndexedDB and returns the renderer's import result. */
export async function importLocalPaths(
  paths: string[],
): Promise<{ added: LocalTrackRecord[]; duplicates: string[]; failed: string[] }> {
  const added: LocalTrackRecord[] = [];
  const failed: string[] = [];
  for (const key of paths) {
    const file = pendingFiles.get(key);
    pendingFiles.delete(key);
    if (!file) {
      failed.push(key);
      continue;
    }
    try {
      const { title, artist } = parseName(file.name);
      const id =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const durationMs = await probeDuration(file);
      const record: StoredLocalFile = {
        id,
        title,
        artist,
        durationMs,
        addedAt: Date.now(),
        blob: file,
      };
      await tx("readwrite", (store) => store.put(record));
      blobCache.set(id, file);
      added.push(stripBlob(record));
    } catch {
      failed.push(key);
    }
  }
  return { added, duplicates: [], failed };
}

export async function listLocalTracks(): Promise<LocalTrackRecord[]> {
  try {
    const rows = (await tx("readonly", (store) => store.getAll())) as StoredLocalFile[];
    blobCache.clear();
    for (const row of rows) {
      if (row.blob) blobCache.set(row.id, row.blob);
    }
    return rows.map(stripBlob);
  } catch {
    return [];
  }
}

export async function removeLocalTracks(ids: string[]): Promise<void> {
  for (const id of ids) {
    const url = objectUrls.get(id);
    if (url) {
      URL.revokeObjectURL(url);
      objectUrls.delete(id);
    }
    blobCache.delete(id);
    await tx("readwrite", (store) => store.delete(id));
  }
}

export async function removeAllLocalTracks(): Promise<void> {
  for (const url of objectUrls.values()) URL.revokeObjectURL(url);
  objectUrls.clear();
  blobCache.clear();
  await tx("readwrite", (store) => store.clear());
}

export async function localTracksUsage(): Promise<{ bytes: number; count: number }> {
  try {
    const rows = (await tx("readonly", (store) => store.getAll())) as StoredLocalFile[];
    return {
      bytes: rows.reduce((sum, row) => sum + (row.blob?.size ?? 0), 0),
      count: rows.length,
    };
  } catch {
    return { bytes: 0, count: 0 };
  }
}

async function loadBlob(id: string): Promise<Blob | null> {
  if (blobCache.has(id)) return blobCache.get(id) ?? null;
  try {
    const row = (await tx("readonly", (store) => store.get(id))) as StoredLocalFile | undefined;
    if (row?.blob) {
      blobCache.set(id, row.blob);
      return row.blob;
    }
  } catch {
    /* ignore */
  }
  return null;
}

/** Synchronous blob: URL for <audio>/<img> src rewriting (cache warmed at boot). */
export function localBlobUrl(protocolUrl: string): string {
  const id = /^liner-local:\/\/(?:audio|cover)\/([^/?#]+)/.exec(protocolUrl)?.[1];
  if (!id) return protocolUrl;
  const blob = blobCache.get(id);
  if (!blob) return protocolUrl;
  let url = objectUrls.get(id);
  if (!url) {
    url = URL.createObjectURL(blob);
    objectUrls.set(id, url);
  }
  return url;
}

/** Serve liner-local://audio/<id> and liner-local://cover/<id> through fetch. */
export async function respondLocalProtocol(
  rawUrl: string,
  init?: RequestInit,
): Promise<Response | null> {
  const match = /^liner-local:\/\/(audio|cover)\/([^/?#]+)/.exec(rawUrl);
  if (!match) return null;
  const [, kind, id] = match;
  const blob = await loadBlob(id);
  if (!blob) {
    return new Response("Local file not found", { status: 404 });
  }
  const type = kind === "cover" ? "image/jpeg" : blob.type || "audio/mpeg";
  const range =
    init?.headers instanceof Headers
      ? init.headers.get("range")
      : Array.isArray(init?.headers)
        ? init.headers.find(([k]) => k.toLowerCase() === "range")?.[1] ?? null
        : (init?.headers as Record<string, string> | undefined)?.range ??
          (init?.headers as Record<string, string> | undefined)?.Range ??
          null;
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (m) {
      const start = m[1] ? Number(m[1]) : 0;
      const end = m[2] ? Math.min(Number(m[2]), blob.size - 1) : blob.size - 1;
      if (start <= end && start < blob.size) {
        const slice = blob.slice(start, end + 1);
        return new Response(slice, {
          status: 206,
          headers: {
            "content-type": type,
            "content-length": String(slice.size),
            "content-range": `bytes ${start}-${end}/${blob.size}`,
            "accept-ranges": "bytes",
          },
        });
      }
      return new Response(null, {
        status: 416,
        headers: { "content-range": `bytes */${blob.size}` },
      });
    }
  }
  return new Response(blob, {
    status: 200,
    headers: {
      "content-type": type,
      "content-length": String(blob.size),
      "accept-ranges": "bytes",
    },
  });
}
