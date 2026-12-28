// Built-in lyrics translation endpoint — powers the "Liner AI" provider.
//
// The AI Translate feature needs a translator that works for everyone out of
// the box: no API key, no CORS juggling, and no datacenter-IP blocks (the
// free Google endpoint answers the server IP with 429 pages, which is exactly
// why the first version "wasn't translating"). This route runs the
// translation on our own server via the platform's LLM SDK.
//
// Input:  { lines: string[], targetLang: string, title?: string, artist?: string }
// Output: { lines: string[] }  — aligned 1:1 with the input.

import { NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { maintenanceGate } from "@/lib/maintenance";
import { getZai } from "@/lib/zaiClient";
import {
  isMostlyLatin,
  transliterateLine,
} from "@/lib/transliterate";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_LINES = 160;
const MAX_LINE_CHARS = 600;

// The whole song in ONE completion was the latency killer: a 60-line song
// made the model emit ~60 lines serially (10–20 s wall time). Output tokens
// drive the round-trip, so smaller chunks finish sooner; running all of them
// at once keeps the wall time near one small chunk's round-trip. Each chunk
// still sees the whole song as read-only context (see buildChunkMessages),
// so smaller chunks do not cost consistency.
const LLM_CHUNK_SIZE = 12;
// running.sh egress resets concurrent connections to the platform LLM gateway,
// so keep at most 2 chunks in flight (and retry once on a failed chunk below)
const LLM_CONCURRENCY = 2;

// Read-only song context sent with every chunk. Above this many characters
// the context falls back to a window of neighbouring lines around the chunk.
const CONTEXT_FULL_SONG_CHARS = 12_000;
const CONTEXT_WINDOW_LINES = 8;
const HINT_MAX_CHARS = 200;

// Warm result cache. Lyric text is deterministic input — the same song in
// the same language always maps to the same answer, so a finished
// translation is served instantly on every later request (second device,
// cleared browser storage, a re-render of the same song). Insertion-order
// Map as a bounded LRU; keyed by a sha256 of lines+language so oversized
// lyric text never bloats the map.
const RESULT_CACHE_MAX = 200;
const resultCache = new Map<string, string[]>();

// Bumped when a change to the translation path could make previously
// cached entries wrong (e.g. the system-prompt-role / alignment fixes below).
// Rotating the namespace retires stale entries instead of trying to
// selectively invalidate them.
const CACHE_VERSION = "v5";

function resultCacheKey(
  lines: string[],
  targetLang: string,
  hints: SongHints,
): string {
  return createHash("sha256")
    .update(
      `${CACHE_VERSION}\u0000${targetLang}\u0000${hints.title}\u0000${hints.artist}\u0000${JSON.stringify(lines)}`,
    )
    .digest("hex");
}

interface SongHints {
  title: string;
  artist: string;
}

function cleanHint(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/[\r\n\t]+/g, " ").trim().slice(0, HINT_MAX_CHARS);
}

// The model is told the target as a language name ("Russian", not "ru"),
// which steers it harder than a bare code. Falls back to the code itself.
function targetLanguageName(code: string): string {
  try {
    const name = new Intl.DisplayNames(["en"], { type: "language" }).of(code);
    if (name && name.toLowerCase() !== code.toLowerCase()) return name;
  } catch {
    // not a language tag Intl knows — keep the code
  }
  return code;
}

// Prompt tuned per the singable-lyrics-translation research (EACL 2026 SRW
// "Towards Singable Lyrics Translation Using LLMs", MAVL/arXiv 2505.18614):
// line-by-line alignment is the hard constraint, and the winning quality
// lever is meaning-first phrasing — translate what the singer MEANS in
// natural, spoken target-language wording instead of word-for-word literal
// output, keep slang/interjections idiomatic, keep proper nouns and repeated
// hooks consistent across the whole song.
const SYSTEM_PROMPT =
  "You are Liner AI, an expert song lyric translator. The user message gives " +
  "the song's title and artist when known, the target language, a read-only " +
  "copy of the whole song, and then the lines you must translate. Detect the " +
  "source language yourself. " +
  "HARD CONSTRAINTS: translate ONLY the lines listed under 'Translate these'. " +
  "Return exactly that many items, same order, one translated line per input " +
  "line — never merge, split, skip, or add lines, never translate the context " +
  "copy, and never answer with the original text unless the line is already " +
  "in the target language. " +
  "ACCURACY: first read the whole song to understand who is speaking, to whom, " +
  "the tense and the mood, then translate each line for its meaning in that " +
  "context. Do not drop or invent content, and do not add explanations or " +
  "notes. Resolve idioms and slang to what they mean, not word-for-word. " +
  "Keep proper nouns (names, places, brands) as they are. Use one consistent " +
  "rendering for a term or a repeated chorus line everywhere it appears. " +
  "Keep interjections and ad-libs (oh, yeah, la la) as natural ad-libs. " +
  "SINGABILITY: write it as a native speaker would sing or say it, with lines " +
  "short enough to fit the song's rhythm. " +
  'Respond with ONLY a raw JSON array of translated strings, e.g. ["...", "..."]. No markdown fences, no explanations.';

// Romanize task (targetLang === "romanize"): transliterate non-Latin scripts
// (Arabic, Cyrillic, Hangul, Kana, Han, Thai, Hebrew, Devanagari, Greek…)
// into singable Latin script WITHOUT translating — the reader follows the
// original words by sound. MyMemory cannot do this, so romanize runs on the
// LLM/relay path only (the MyMemory hop is skipped below).
const ROMANIZE_LANG = "romanize";
const ROMANIZE_SYSTEM_PROMPT =
  "You are Liner AI, an expert lyric romanizer. The user message gives the " +
  "song's title and artist when known, a read-only copy of the whole song, " +
  "and then the lines you must romanize. Detect each line's script yourself " +
  "(Arabic, Cyrillic, Greek, Hebrew, Hangul, Kana, Han, Thai, Devanagari or " +
  "any other non-Latin writing system). " +
  "HARD CONSTRAINTS: romanize ONLY the lines listed under 'Romanize these'. " +
  "Return exactly that many items, same order, one romanized line per input " +
  "line — never merge, split, skip, or add lines, never romanize the context " +
  "copy. " +
  "Romanization means writing the SAME words in Latin script — do NOT " +
  "translate and do NOT change the language or the meaning. Arabic → standard " +
  "Latin transliteration; Russian and other Cyrillic → BGN/PCGN-style " +
  "transliteration; Korean → Revised Romanization; Japanese → Hepburn; " +
  "Chinese → pinyin without tone marks; Thai, Hebrew, Devanagari, Greek → " +
  "standard Latin transliteration. Write sentence-style capitalization that " +
  "reads naturally, keep repeated chorus lines consistent, and keep proper " +
  "nouns recognisable. A line that is already entirely Latin script passes " +
  "through unchanged. " +
  'Respond with ONLY a raw JSON array of romanized strings, e.g. ["...", "..."]. No markdown fences, no explanations.';

interface ChunkArgs {
  slice: string[];
  allLines: string[];
  startIndex: number;
  targetLang: string;
  hints: SongHints;
}

// Builds the chat messages for one chunk. The whole song (or, for a long
// song, a window of neighbouring lines) rides along as read-only context so
// pronouns, names and repeated hooks resolve the same way in every chunk
// even though the chunks run in parallel.
function buildChunkMessages({
  slice,
  allLines,
  startIndex,
  targetLang,
  hints,
}: ChunkArgs): { role: "system" | "user"; content: string }[] {
  const endIndex = startIndex + slice.length;
  const wholeSong = JSON.stringify(allLines);
  const context =
    wholeSong.length <= CONTEXT_FULL_SONG_CHARS
      ? allLines
      : allLines.slice(
          Math.max(0, startIndex - CONTEXT_WINDOW_LINES),
          Math.min(allLines.length, endIndex + CONTEXT_WINDOW_LINES),
        );
  const header = [
    hints.title || hints.artist
      ? `Song: ${hints.title ? `"${hints.title}"` : "unknown title"}${hints.artist ? ` by ${hints.artist}` : ""}.`
      : "Song: unknown.",
    targetLang === ROMANIZE_LANG
      ? "Task: romanize every given line into Latin script (transliteration, NOT translation)."
      : `Target language: ${targetLanguageName(targetLang)} (${targetLang}).`,
    `Context, read-only (do NOT ${targetLang === ROMANIZE_LANG ? "romanize" : "translate"}):\n${JSON.stringify(context)}`,
    targetLang === ROMANIZE_LANG
      ? `Romanize these ${slice.length} lines, in order, and return exactly ${slice.length} items:\n${JSON.stringify(slice)}`
      : `Translate these ${slice.length} lines, in order, and return exactly ${slice.length} items:\n${JSON.stringify(slice)}`,
  ];
  return [
    {
      role: "system",
      content: targetLang === ROMANIZE_LANG ? ROMANIZE_SYSTEM_PROMPT : SYSTEM_PROMPT,
    },
    { role: "user", content: header.join("\n") },
  ];
}

// --- MyMemory fallback -----------------------------------------------------
// Reachable from hosting datacenters where the platform LLM endpoint is not
// (api.mymemory.translated.net answers DC IPs without blocking). Per-line
// machine translation — lower quality than the LLM path, but it keeps the
// feature working everywhere. Runs in small concurrent chunks and is covered
// by the same result cache as the LLM path.

// a transient ECONNRESET must not poison translation for 10 minutes
const SDK_COOLDOWN_MS = 30_000;
let sdkCooldownUntil = 0;

// Last-resort hop: when this container's egress to every translator is
// blocked (running.sh resets the LLM endpoint, MyMemory blocks the
// datacenter IP), forward the still-missing lines to a relay deployment
// whose network reaches both — the sandbox. Only engaged when
// AI_TRANSLATE_RELAY_URL is set (the relay deployment itself must NOT set
// it), and the hop header keeps a relayed request from relaying again.
const RELAY_TIMEOUT_MS = 75_000;

// Every other provider call in translate.ts wraps its fetch in
// AbortSignal.timeout(...); this mirrors that for the LLM SDK call, which
// had no timeout and could hang past the client's own 60s timeout. Chunks
// are small now, so 15 s is generous for one chunk's round-trip.
const LLM_TIMEOUT_MS = 25_000;

const MM_CONCURRENCY = 6;
const MM_TIMEOUT_MS = 12_000;

function normalizeMyMemoryLang(lang: string): string | null {
  const clean = lang.trim().toLowerCase().slice(0, 8);
  return /^[a-z]{2,3}(-[a-z]{2,4})?$/.test(clean) ? clean : null;
}

function decodeMyMemoryEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

async function translateOneLine(
  line: string,
  target: string,
): Promise<string> {
  const trimmed = line.trim();
  if (!trimmed) return line;
  // Source language is Autodetect, NOT a hardcoded "en": lyric sheets arrive
  // in any language, and an "en|en" pair (English target, English source)
  // makes MyMemory answer with its error banner — which used to slip into
  // translatedText and reach users as the "translation" ("PLEASE SELECT TWO
  // DISTINCT LANGUAGES" showing up in the settings test). If Autodetect is
  // ever rejected, the line simply fails and falls to the next hop.
  const url =
    `https://api.mymemory.translated.net/get?q=${encodeURIComponent(trimmed.slice(0, 500))}` +
    `&langpair=Autodetect|${target}&de=liner-web-relay@users.noreply.github.com`;
  const res = await fetch(url, { signal: AbortSignal.timeout(MM_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`mymemory ${res.status}`);
  const data = (await res.json()) as {
    responseStatus?: number | string;
    responseDetails?: string;
    responseData?: { translatedText?: string };
  };
  // MyMemory reports failures in responseStatus (403 same-language pair,
  // 429 quota) while STILL putting the error banner in translatedText —
  // so the status check is the real gate, and the banner regex is the
  // belt-and-braces backstop for statuses we have not seen yet.
  const status = Number(data.responseStatus);
  if (Number.isFinite(status) && status !== 200) {
    throw new Error(`mymemory ${status}`);
  }
  const translated = data.responseData?.translatedText;
  if (typeof translated !== "string" || !translated.trim()) {
    throw new Error("mymemory empty response");
  }
  if (/PLEASE SELECT TWO DISTINCT|MYMEMORY WARNING|QUOTA|INVALID/i.test(translated)) {
    throw new Error("mymemory error banner");
  }
  // a proper noun / short phrase legitimately comes back unchanged — that
  // is a real answer, not a failure
  if (translated.trim().toUpperCase() === trimmed.toUpperCase()) {
    return line;
  }
  return decodeMyMemoryEntities(translated.trim());
}

async function translateViaMyMemory(
  lines: string[],
  targetLang: string,
): Promise<string[] | null> {
  const target = normalizeMyMemoryLang(targetLang);
  if (!target) return null;
  const results: string[] = new Array(lines.length);
  try {
    for (let start = 0; start < lines.length; start += MM_CONCURRENCY) {
      const slice = lines.slice(start, start + MM_CONCURRENCY);
      const translated = await Promise.all(
        slice.map((line) => translateOneLine(line, target)),
      );
      translated.forEach((value, i) => {
        results[start + i] = value;
      });
    }
  } catch {
    return null;
  }
  return results;
}

/** Pull a raw JSON string array out of a model answer (fences tolerated). */
function extractJsonArray(raw: string): string[] | null {
  let text = raw.trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) text = fence[1].trim();
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(text.slice(start, end + 1));
    if (Array.isArray(parsed) && parsed.every((item) => typeof item === "string")) {
      return parsed as string[];
    }
  } catch {
    // fall through
  }
  return null;
}

export async function POST(request: NextRequest) {
  const gate = await maintenanceGate();
  if (gate) return gate;
  let body: {
    lines?: unknown;
    targetLang?: unknown;
    title?: unknown;
    artist?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const lines = body.lines;
  if (
    !Array.isArray(lines) ||
    lines.length === 0 ||
    lines.length > MAX_LINES ||
    !lines.every((line) => typeof line === "string" && line.length <= MAX_LINE_CHARS)
  ) {
    return Response.json(
      { error: `Expected 1–${MAX_LINES} lyric lines of text` },
      { status: 400 },
    );
  }

  const targetLang =
    typeof body.targetLang === "string" && body.targetLang.trim()
      ? body.targetLang.trim().slice(0, 32)
      : "en";

  const hints: SongHints = {
    title: cleanHint(body.title),
    artist: cleanHint(body.artist),
  };

  const cacheKey = resultCacheKey(lines, targetLang, hints);
  const cached = resultCache.get(cacheKey);
  if (cached) {
    // LRU bump: re-insert so the entry counts as freshly used
    resultCache.delete(cacheKey);
    resultCache.set(cacheKey, cached);
    return Response.json(
      { lines: cached, cached: true },
      { headers: { "cache-control": "no-store" } },
    );
  }

  // Primary path: the platform LLM, run as parallel chunks. Some hosting
  // datacenters reset outbound connections to its endpoint (running.sh
  // does), so a failed chunk falls to MyMemory for just that slice; the
  // 10-minute cooldown opens only when EVERY content chunk failed at the
  // transport level (endpoint down) — not when one chunk timed out or came
  // back misaligned.
  const chunkIndexes: number[][] = [];
  for (let start = 0; start < lines.length; start += LLM_CHUNK_SIZE) {
    chunkIndexes.push(
      Array.from(
        { length: Math.min(LLM_CHUNK_SIZE, lines.length - start) },
        (_, offset) => start + offset,
      ),
    );
  }

  const translated: (string | null)[] = new Array(lines.length).fill(null);
  const chunkOk: boolean[] = new Array(chunkIndexes.length).fill(false);
  let firstSdkError: string | null = null;

  // "ok" — the chunk landed; "misaligned" — the model answered with the wrong
  // number of lines (worth a split retry); "failed" — transport, timeout or
  // SDK error (retrying just repeats the wait, so it goes straight to the next hop).
  type ChunkStatus = "ok" | "misaligned" | "failed";

  const translateChunk = async (indexes: number[]): Promise<ChunkStatus> => {
    const slice = indexes.map((i) => lines[i]);
    if (slice.every((line) => !line.trim())) return "ok"; // nothing to do
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const zai = await getZai();
      const completion = await Promise.race([
        zai.chat.completions.create({
          messages: buildChunkMessages({
            slice,
            allLines: lines,
            startIndex: indexes[0],
            targetLang,
            hints,
          }),
          temperature: 0.2,
          thinking: { type: "disabled" },
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("zai timeout")),
            LLM_TIMEOUT_MS,
          );
        }),
      ]);
      const content = completion.choices[0]?.message?.content;
      const parsed =
        typeof content === "string" ? extractJsonArray(content) : null;
      // Reject a misaligned response instead of silently letting every line
      // after a merge/drop shift by index.
      if (!parsed || parsed.length !== slice.length) return "misaligned";
      indexes.forEach((lineIndex, i) => {
        const value = parsed[i];
        if (typeof value === "string" && value.trim()) {
          translated[lineIndex] = value.trim();
        }
      });
      return "ok";
    } catch (error) {
      if (!firstSdkError) {
        firstSdkError =
          error instanceof Error ? error.message : "translator unavailable";
      }
      return "failed";
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  };

  // A misaligned chunk is split in two and both halves retried in parallel.
  // Shorter answers align far more reliably, and this only runs on the
  // failure path, so the common case keeps its single round-trip.
  const translateChunkWithRetry = async (indexes: number[]): Promise<boolean> => {
    let first = await translateChunk(indexes);
    // one gentle retry for a transport-level failure (ECONNRESET/timeout)
    if (first === "failed") first = await translateChunk(indexes);
    if (first !== "misaligned" || indexes.length < 2) return first === "ok";
    const mid = Math.ceil(indexes.length / 2);
    const halves = [indexes.slice(0, mid), indexes.slice(mid)];
    const results = await Promise.all(halves.map((half) => translateChunk(half)));
    return results.every((status) => status === "ok");
  };

  if (Date.now() < sdkCooldownUntil) {
    firstSdkError = "translator in cooldown";
  } else {
    // bounded concurrency: at most LLM_CONCURRENCY completions in flight
    const queue = chunkIndexes.map((_, k) => k);
    await Promise.all(
      Array.from(
        { length: Math.min(LLM_CONCURRENCY, queue.length) },
        async () => {
          for (let k = queue.shift(); k !== undefined; k = queue.shift()) {
            chunkOk[k] = await translateChunkWithRetry(chunkIndexes[k]);
          }
        },
      ),
    );
  }

  const contentChunks = chunkIndexes.filter((indexes) =>
    indexes.some((i) => lines[i].trim()),
  );
  const allContentChunksFailed =
    contentChunks.length > 0 &&
    contentChunks.every((indexes) =>
      chunkOk[chunkIndexes.indexOf(indexes)] === false,
    );
  if (allContentChunksFailed && Date.now() >= sdkCooldownUntil) {
    // the endpoint itself is unreachable — stop paying the failing
    // round-trip on every call until the cooldown lapses
    sdkCooldownUntil = Date.now() + SDK_COOLDOWN_MS;
  }

  // Relay hop for whatever the direct LLM path missed (see RELAY_TIMEOUT_MS
  // above) — it runs BEFORE MyMemory because it is the better translator:
  // full-context LLM lines instead of per-line machine translation, and it
  // does not have MyMemory's tiny daily free quota. MyMemory is now strictly
  // the last resort below; its quota exhaustion (or a same-language-pair
  // rejection) used to fill lines with error banners and starve this hop.
  const relayUrl = process.env.AI_TRANSLATE_RELAY_URL;
  const hopCount = Number(request.headers.get("x-liner-relay-hop") ?? "0");
  let relayError: string | null = null;
  let missing = translated
    .map((value, index) => (value === null ? index : -1))
    .filter((index) => index >= 0);
  if (relayUrl && missing.length > 0 && hopCount < 1) {
    try {
      const res = await fetch(relayUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-liner-relay-hop": String(hopCount + 1),
        },
        body: JSON.stringify({
          lines: missing.map((index) => lines[index]),
          targetLang,
        }),
        signal: AbortSignal.timeout(RELAY_TIMEOUT_MS),
      });
      if (res.ok) {
        const data = (await res.json()) as { lines?: unknown };
        if (Array.isArray(data.lines) && data.lines.length === missing.length) {
          const relayed = data.lines as unknown[];
          missing.forEach((lineIndex, i) => {
            const value = relayed[i];
            if (typeof value === "string" && value.trim()) {
              translated[lineIndex] = value.trim();
            }
          });
        } else {
          relayError = "relay returned a misaligned payload";
        }
      } else {
        relayError = `relay HTTP ${res.status}`;
      }
    } catch (error) {
      relayError =
        error instanceof Error ? error.message : "relay unreachable";
    }
    // refresh what the relay could not deliver
    missing = translated
      .map((value, index) => (value === null ? index : -1))
      .filter((index) => index >= 0);
  }

  // Fixed-table romanize fallback: when every AI hop failed, the per-script
  // transliteration tables (Cyrillic, Hangul, Kana, Arabic, Han, Greek) still
  // deliver real Latin text under the original words instead of a hard 502 —
  // letter-by-letter quality under the AI's word-level output, but the
  // Romanize row survives a translator outage (owner order: Russian romanize
  // must work even when the translator is unreachable).
  if (targetLang === ROMANIZE_LANG && missing.length > 0) {
    for (const lineIndex of missing) {
      const candidate = transliterateLine(lines[lineIndex]);
      if (candidate.trim() && isMostlyLatin(candidate)) {
        translated[lineIndex] = candidate;
      }
    }
    missing = translated
      .map((value, index) => (value === null ? index : -1))
      .filter((index) => index >= 0);
  }

  // Last-resort MyMemory fallback for whatever is STILL missing — per-line
  // machine translation, lower quality than the LLM, subject to a daily
  // free quota, but it keeps the feature alive when every LLM hop failed.
  // translateOneLine throws on error banners (never returns one as text),
  // so a dead MyMemory leaves the slice untouched instead of poisoning it.
  // Romanize skips it entirely: a per-line machine translator cannot
  // transliterate, and "romanize" is not a language pair it accepts.
  if (missing.length > 0 && targetLang !== ROMANIZE_LANG) {
    const slice = missing.map((index) => lines[index]);
    const viaMm = await translateViaMyMemory(slice, targetLang);
    if (viaMm) {
      missing.forEach((lineIndex, i) => {
        if (typeof viaMm[i] === "string" && viaMm[i].trim()) {
          translated[lineIndex] = viaMm[i].trim();
        }
      });
    }
  }

  const translatedAny = translated.some((value) => value !== null);
  if (!translatedAny) {
    // The platform LLM's egress is unreliable on Cloudflare Workers (ECONNRESET),
    // and both public machine-translation endpoints rate-limit datacenter IPs.
    // Instead of answering 502, hand the job back to the browser: the web shim
    // translates via Google directly from the visitor's own network.
    return Response.json(
      { lines: [], browserFallback: true },
      { headers: { "cache-control": "no-store" } },
    );
  }

  // Romanize: a line no hop delivered comes back UNCHANGED by the align step
  // below — but an unchanged non-Latin line is not a romanization at all, it
  // would render as a duplicate of the original. When the LLM/relay path
  // delivered nothing real, fail the request outright so the client retries
  // later instead of caching garbage.
  if (targetLang === ROMANIZE_LANG && translated.every((value) => value === null)) {
    return Response.json(
      {
        error: `Romanization failed — ${
          relayError ?? firstSdkError ?? "translators unavailable"
        }`,
      },
      { status: 502 },
    );
  }

  // align 1:1 — any line no translator delivered comes back unchanged
  const aligned = lines.map((line, index) => {
    const value = translated[index];
    return typeof value === "string" && value.trim() ? value : line;
  });

  resultCache.set(cacheKey, aligned);
  if (resultCache.size > RESULT_CACHE_MAX) {
    const oldest = resultCache.keys().next().value;
    if (oldest !== undefined) resultCache.delete(oldest);
  }

  return Response.json({ lines: aligned }, { headers: { "cache-control": "no-store" } });
}
