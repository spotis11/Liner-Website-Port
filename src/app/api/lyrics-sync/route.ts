// Lyrics sync engine: when the upstream lyrics provider only has unsynced
// (plain) text, the app offers a "Sync lyrics" action. The engine talks to the
// Evi catalog (evi.wtf — the native app's own lyrics service, whose
// word-level synced lines power its fullscreen player) and to LRCLIB as a
// fallback, converts whatever it finds into the Musixmatch richsync JSON the
// SPA's parser already understands, and can queue a real Evi sync job for
// tracks nobody has synced yet.
//
//   POST /api/lyrics-sync  {title, artist, durationMs?}
//     -> {status:"synced", provider, format:"richsync", content}
//      | {status:"queued", position, song:{title, artist}}   (poll GET)
//      | {status:"not_found"} | {status:"unavailable"}
//   GET /api/lyrics-sync?title=&artist=&durationMs=
//     -> same, minus queueing (the poll step; also returns queued songs'
//        lyrics once Evi's workers finish)
//
// The Evi session cookie (aural_session, from the owner's account) comes from
// the EVI_SESSION environment variable; without it the engine can still serve
// instantly-synced lines from Evi/LRCLIB but cannot queue new sync jobs.

import { NextRequest } from "next/server";
import { maintenanceGate } from "@/lib/maintenance";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const EVI_ORIGIN = "https://evi.wtf";
const EVI_UA = "EviNative/0.1.0";
const LRCLIB_ORIGIN = "https://lrclib.net";
const UPSTREAM_TIMEOUT_MS = 12_000;
const SYNC_POST_TIMEOUT_MS = 20_000;
const SYNC_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
// light per-IP guard: the queued-sync path runs on the owner's Evi account
const RATE_LIMIT_MAX = 24;
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;

interface EviWord {
  word?: string;
  startTime?: number;
  endTime?: number;
}
interface EviLine {
  words?: EviWord[];
  startTime?: number;
  endTime?: number;
}
interface EviLyricsAnswer {
  lines?: EviLine[];
  plain?: string | null;
  source?: string | null;
  sync?: { status?: string; version?: number } | null;
}
interface EviSearchSong {
  id: string;
  title: string;
  artist: string;
  duration?: number;
}

interface EngineAnswer {
  status: "synced" | "queued" | "not_found" | "unavailable";
  provider?: string;
  format?: "richsync";
  content?: string;
  position?: number;
  song?: { title: string; artist: string };
}

const syncedCache = new Map<
  string,
  { answer: EngineAnswer; at: number }
>();
const rateHits = new Map<string, number[]>();

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function cacheKey(title: string, artist: string): string {
  return `${normalize(title)}|${normalize(artist)}`;
}

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const hits = (rateHits.get(ip) ?? []).filter(
    (t) => now - t < RATE_LIMIT_WINDOW_MS,
  );
  hits.push(now);
  rateHits.set(ip, hits);
  if (rateHits.size > 5000) rateHits.clear();
  return hits.length > RATE_LIMIT_MAX;
}

function eviHeaders(): HeadersInit {
  const session = process.env.EVI_SESSION ?? "";
  return {
    "user-agent": EVI_UA,
    accept: "application/json",
    ...(session ? { cookie: session } : {}),
  };
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T | null> {
  try {
    const res = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(
        init?.method === "POST" ? SYNC_POST_TIMEOUT_MS : UPSTREAM_TIMEOUT_MS,
      ),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

function lineText(line: EviLine): string {
  if (line.words?.length) {
    return line.words
      .map((w) => w.word ?? "")
      .join("")
      .trim();
  }
  return "";
}

/** Evi's word-timed lines -> Musixmatch richsync JSON the SPA parser eats. */
function eviLinesToRichsync(lines: EviLine[]): string | null {
  const usable = lines.filter((l) => lineText(l));
  if (usable.length === 0) return null;
  const out = usable.map((line, i) => {
    const startMs = line.startTime ?? 0;
    const endMs =
      line.endTime ?? usable[i + 1]?.startTime ?? startMs + 5000;
    // each word keeps its OWN start: richsync's `o` is the per-token start in
    // seconds (absolute; the SPA parser treats values below the line start as
    // relative). Without it every word inherited the line's start and a
    // synced line lit all at once.
    const wordRows = line.words?.length
      ? line.words
          .map((w) => ({ word: w.word ?? "", start: w.startTime }))
          .filter((w) => w.word.length > 0)
      : [{ word: lineText(line), start: startMs }];
    const tokens = wordRows.map((w) => {
      // never inject spaces: Evi's tokens already carry the line's own
      // spacing ("Ev", "ery ", "day "), and a split INSIDE a word has none
      // ("pret" + "ty") - adding one rendered "pret ty" on most songs.
      const o =
        typeof w.start === "number" && w.start > 0
          ? Math.round(w.start) / 1000
          : undefined;
      return o === undefined ? { c: w.word } : { c: w.word, o };
    });
    return {
      ts: Math.round(startMs) / 1000,
      te: Math.round(Math.max(endMs, startMs + 500)) / 1000,
      l: tokens,
    };
  });
  return JSON.stringify(out);
}

/** LRCLIB's "[mm:ss.xx] text" -> the same richsync JSON. */
function lrcToRichsync(lrc: string): string | null {
  const rows: { ts: number; text: string }[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const m = /^\s*\[(\d{1,2}):(\d{1,2})(?:[.:](\d{1,3}))?\]\s*(.*)$/.exec(raw);
    if (!m) continue;
    const minutes = Number(m[1]);
    const seconds = Number(m[2]);
    const fraction = m[3] ? Number(`0.${m[3]}`) : 0;
    const text = m[4].trim();
    if (!text) continue;
    rows.push({ ts: minutes * 60 + seconds + fraction, text });
  }
  if (rows.length === 0) return null;
  rows.sort((a, b) => a.ts - b.ts);
  const out = rows.map((row, i) => {
    const next = rows[i + 1]?.ts ?? row.ts + 5;
    return {
      ts: row.ts,
      te: Math.max(next - 0.05, row.ts + 0.5),
      l: [{ c: row.text }],
    };
  });
  return JSON.stringify(out);
}

function scoreSong(song: EviSearchSong, title: string, artist: string, durationMs?: number): number {
  const nTitle = normalize(song.title ?? "");
  const nWant = normalize(title);
  const nArtist = normalize(song.artist ?? "");
  const nWantArtist = normalize(artist);
  let score = 0;
  if (nTitle === nWant) score += 60;
  else if (nTitle.includes(nWant) || nWant.includes(nTitle)) score += 34;
  if (nArtist === nWantArtist) score += 30;
  else if (nArtist && (nArtist.includes(nWantArtist) || nWantArtist.includes(nArtist))) score += 16;
  if (durationMs && durationMs > 0 && song.duration) {
    const diff = Math.abs(song.duration * 1000 - durationMs);
    if (diff <= 2000) score += 24;
    else if (diff <= 8000) score += 12;
    else if (diff > 30000) score -= 14;
  }
  return score;
}

async function eviFindSong(
  title: string,
  artist: string,
  durationMs?: number,
): Promise<EviSearchSong | null> {
  const query = `${title} ${artist}`.trim();
  const answer = await fetchJson<{ results?: EviSearchSong[] }>(
    `${EVI_ORIGIN}/api/search?q=${encodeURIComponent(query)}&limit=8`,
    { headers: eviHeaders() },
  );
  const results = answer?.results ?? [];
  if (results.length === 0) return null;
  return results
    .map((song) => ({ song, score: scoreSong(song, title, artist, durationMs) }))
    .sort((a, b) => b.score - a.score)
    .filter((x) => x.score > 20)[0]?.song ?? results[0];
}

async function eviLyrics(title: string, artist: string): Promise<EviLyricsAnswer | null> {
  return fetchJson<EviLyricsAnswer>(
    `${EVI_ORIGIN}/api/lyrics?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}`,
    { headers: eviHeaders() },
  );
}

async function lrclibSynced(
  title: string,
  artist: string,
  durationMs?: number,
): Promise<string | null> {
  const params = new URLSearchParams({ track_name: title, artist_name: artist });
  if (durationMs && durationMs > 0) {
    params.set("duration", String(Math.round(durationMs / 1000)));
  }
  const direct = await fetchJson<{ syncedLyrics?: string | null }>(
    `${LRCLIB_ORIGIN}/api/get?${params.toString()}`,
    { headers: { "user-agent": EVI_UA } },
  );
  if (direct?.syncedLyrics) return direct.syncedLyrics;
  const search = await fetchJson<
    { syncedLyrics?: string | null; duration?: number }[] | null
  >(`${LRCLIB_ORIGIN}/api/search?${params.toString()}`, {
    headers: { "user-agent": EVI_UA },
  });
  const withSync = (search ?? []).find((row) => row.syncedLyrics);
  return withSync?.syncedLyrics ?? null;
}

async function engine(
  title: string,
  artist: string,
  durationMs: number | undefined,
  allowQueue: boolean,
): Promise<EngineAnswer> {
  const key = cacheKey(title, artist);
  const cached = syncedCache.get(key);
  if (cached && Date.now() - cached.at < SYNC_CACHE_TTL_MS) {
    return cached.answer;
  }

  // 1) Evi: find the song in their catalog, then read its lyrics state
  const song = await eviFindSong(title, artist, durationMs);
  if (song) {
    const lookupTitle = song.title || title;
    const lookupArtist = song.artist || artist;
    const answer = await eviLyrics(lookupTitle, lookupArtist);
    const lines = answer?.lines ?? [];
    if (lines.length > 0) {
      const content = eviLinesToRichsync(lines);
      if (content) {
        const found: EngineAnswer = {
          status: "synced",
          provider: `evi (${answer?.source ?? "catalog"})`,
          format: "richsync",
          content,
        };
        syncedCache.set(key, { answer: found, at: Date.now() });
        return found;
      }
    }
    // 2) nothing synced there yet — if Evi's own workers are already on it
    //    (a previous queue call), report the job instead of double-queuing
    const syncStatus = answer?.sync?.status ?? "";
    if (syncStatus === "queued" || syncStatus === "processing" || syncStatus === "pending") {
      return { status: "queued", song: { title: lookupTitle, artist: lookupArtist } };
    }
    const canQueue = allowQueue && Boolean(song.id) && Boolean(process.env.EVI_SESSION);
    if (canQueue) {
      const queued = await fetchJson<{ sync?: { status?: string; position?: number } }>(
        `${EVI_ORIGIN}/api/lyrics/sync`,
        {
          method: "POST",
          headers: { ...eviHeaders(), "content-type": "application/json" },
          body: JSON.stringify({ id: song.id }),
        },
      );
      if (queued?.sync) {
        return {
          status: "queued",
          position: queued.sync.position,
          song: { title: lookupTitle, artist: lookupArtist },
        };
      }
    }

    // 3) LRCLIB fallback: volunteer-synced LRC text, converted like Evi's
    const lrc = await lrclibSynced(title, artist, durationMs);
    if (lrc) {
      const content = lrcToRichsync(lrc);
      if (content) {
        const found: EngineAnswer = {
          status: "synced",
          provider: "lrclib",
          format: "richsync",
          content,
        };
        syncedCache.set(key, { answer: found, at: Date.now() });
        return found;
      }
    }

    // Evi has the song but nobody synced it, and we could not queue a job
    // (no session) — tell the client why; otherwise plain not_found.
    if (song.id && !process.env.EVI_SESSION && allowQueue) {
      return { status: "unavailable" };
    }
    if (canQueue) {
      return { status: "queued", song: { title: lookupTitle, artist: lookupArtist } };
    }
    return { status: "not_found" };
  }

  // 4) no Evi catalog match at all — LRCLIB still might have it
  const lrc = await lrclibSynced(title, artist, durationMs);
  if (lrc) {
    const content = lrcToRichsync(lrc);
    if (content) {
      const found: EngineAnswer = {
        status: "synced",
        provider: "lrclib",
        format: "richsync",
        content,
      };
      syncedCache.set(key, { answer: found, at: Date.now() });
      return found;
    }
  }
  return { status: "not_found" };
}

function parseHint(request: NextRequest): {
  title: string;
  artist: string;
  durationMs?: number;
} | null {
  const title = request.nextUrl.searchParams.get("title") ?? "";
  const artist = request.nextUrl.searchParams.get("artist") ?? "";
  let durationMs: number | undefined;
  const dur = Number(request.nextUrl.searchParams.get("durationMs"));
  if (Number.isFinite(dur) && dur > 0) durationMs = dur;
  if (!title.trim() || !artist.trim()) return null;
  return { title: title.trim(), artist: artist.trim(), durationMs };
}

function clientIp(request: NextRequest): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "local"
  );
}

function answerBody(answer: EngineAnswer): Response {
  return Response.json(answer, {
    headers: { "cache-control": "no-store" },
  });
}

async function handler(request: NextRequest): Promise<Response> {
  const gate = await maintenanceGate();
  if (gate) return gate;

  const ip = clientIp(request);
  if (rateLimited(ip)) {
    return Response.json(
      { error: "Too many sync attempts, try again shortly." },
      { status: 429 },
    );
  }

  let title = "";
  let artist = "";
  let durationMs: number | undefined;
  if (request.method === "POST") {
    const body = (await request.json().catch(() => null)) as {
      title?: string;
      artist?: string;
      durationMs?: number;
    } | null;
    if (!body) return Response.json({ error: "Invalid body." }, { status: 400 });
    title = String(body.title ?? "");
    artist = String(body.artist ?? "");
    const dur = Number(body.durationMs);
    if (Number.isFinite(dur) && dur > 0) durationMs = dur;
  } else {
    const hint = parseHint(request);
    if (!hint) return Response.json({ error: "title and artist required" }, { status: 400 });
    title = hint.title;
    artist = hint.artist;
    durationMs = hint.durationMs;
  }

  const answer = await engine(
    title.slice(0, 300),
    artist.slice(0, 300),
    durationMs,
    request.method === "POST",
  );
  return answerBody(answer);
}

export async function GET(request: NextRequest) {
  return handler(request);
}

export async function POST(request: NextRequest) {
  return handler(request);
}
