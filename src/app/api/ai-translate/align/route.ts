// Word alignment for Liner AI translations.
//
// The translate route returns one translated line per sung line, with no
// timing of its own. A word-timed (richsync) song can still sweep each
// translated word in the sung word it belongs to, but only once something has
// said which sung word that is. This route asks the model for exactly that:
// one integer per translated word, the index of the sung word it is sung on.
// The client validates every map again and falls back to a character-share
// sweep whenever a map is missing or wrong, so this route is best-effort.

import { NextRequest } from "next/server";
import { maintenanceGate } from "@/lib/maintenance";
import { getZai, getZaiConfigOrigin } from "@/lib/zaiClient";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_ITEMS = 160;
const MAX_WORDS = 120;
const MAX_WORD_CHARS = 60;

const ALIGN_CHUNK_SIZE = 12;
const ALIGN_CONCURRENCY = 8;
const ALIGN_TIMEOUT_MS = 15_000;

const SYSTEM_PROMPT = `You align a translated lyric line to the words the singer actually sings.

Each item gives you:
- sung: the sung words of ONE lyric line in singing order, each labelled with its index ("0:word 1:word ...").
- translated: the translation of that same line, split into words, in order.

For every translated word, return the index of the sung word it is sung on.

Rules:
- Return exactly one integer per translated word, in the same order as the translated words.
- Every integer must be an index that exists in sung.
- The integers never decrease from one translated word to the next.
- Several translated words may share one index when they are sung on the same sung word.
- A translated word with no sung counterpart (a particle, an article the target language needs) takes the index of the sung word just before it, or 0 at the start of the line.
- Match by meaning and by position in the line. Do not match by letters alone.

Return only a JSON array with one array of integers per item, in item order. No prose, no markdown.`;

interface AlignItem {
  units: string[];
  words: string[];
}

type ChunkStatus = "ok" | "misaligned" | "failed";

function isWordList(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= MAX_WORDS &&
    value.every(
      (word) => typeof word === "string" && word.length <= MAX_WORD_CHARS,
    )
  );
}

function parseItems(raw: unknown): AlignItem[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_ITEMS) {
    return null;
  }
  const items: AlignItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") return null;
    const { units, words } = entry as { units?: unknown; words?: unknown };
    if (!isWordList(units) || !isWordList(words)) return null;
    items.push({ units, words });
  }
  return items;
}

function buildAlignMessages(items: AlignItem[]) {
  const blocks = items.map((item, index) =>
    [
      `Item ${index} (${item.words.length} translated words):`,
      `sung: ${item.units.map((unit, i) => `${i}:${unit}`).join(" ")}`,
      `translated: ${JSON.stringify(item.words)}`,
    ].join("\n"),
  );
  return [
    { role: "system" as const, content: SYSTEM_PROMPT },
    {
      role: "user" as const,
      content: `Align these ${items.length} items. Return exactly ${items.length} arrays, one per item, each with exactly as many integers as its translated words.\n\n${blocks.join("\n\n")}`,
    },
  ];
}

function extractJsonValue(raw: string): unknown {
  let text = raw.trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) text = fence[1].trim();
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start === -1 || end <= start) return undefined;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return undefined;
  }
}

// A map is valid only when it has one entry per translated word, every entry
// is an integer that names a sung word, and the entries never decrease.
function sanitizeWordMap(
  value: unknown,
  wordCount: number,
  unitCount: number,
): number[] | null {
  if (!Array.isArray(value) || value.length !== wordCount) return null;
  const map: number[] = [];
  let previous = 0;
  for (const entry of value) {
    if (
      typeof entry !== "number" ||
      !Number.isInteger(entry) ||
      entry < previous ||
      entry >= unitCount
    ) {
      return null;
    }
    map.push(entry);
    previous = entry;
  }
  return map;
}

async function alignChunk(
  items: AlignItem[],
): Promise<{ status: ChunkStatus; maps: (number[] | null)[] }> {
  const unmapped = items.map((): number[] | null => null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const zai = await getZai();
    const completion = await Promise.race([
      zai.chat.completions.create({
        messages: buildAlignMessages(items),
        temperature: 0.1,
        thinking: { type: "disabled" },
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("zai timeout")),
          ALIGN_TIMEOUT_MS,
        );
      }),
    ]);
    const content = completion.choices[0]?.message?.content;
    const parsed =
      typeof content === "string" ? extractJsonValue(content) : undefined;
    if (!Array.isArray(parsed) || parsed.length !== items.length) {
      return { status: "misaligned", maps: unmapped };
    }
    return {
      status: "ok",
      maps: items.map((item, i) =>
        sanitizeWordMap(parsed[i], item.words.length, item.units.length),
      ),
    };
  } catch {
    return { status: "failed", maps: unmapped };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

// A chunk that comes back with the wrong number of arrays is split in half and
// retried once, as the translate route does. Transport failures are not retried.
async function alignChunkWithSplit(
  items: AlignItem[],
): Promise<{ maps: (number[] | null)[]; landed: boolean }> {
  const first = await alignChunk(items);
  if (first.status !== "misaligned" || items.length < 2) {
    return { maps: first.maps, landed: first.status === "ok" };
  }
  const mid = Math.ceil(items.length / 2);
  const [head, tail] = await Promise.all([
    alignChunk(items.slice(0, mid)),
    alignChunk(items.slice(mid)),
  ]);
  return {
    maps: [...head.maps, ...tail.maps],
    landed: head.status === "ok" || tail.status === "ok",
  };
}

export async function POST(request: NextRequest) {
  const gate = await maintenanceGate();
  if (gate) return gate;
  let body: { items?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const items = parseItems(body.items);
  if (!items) {
    return Response.json(
      {
        error: `Expected 1–${MAX_ITEMS} items, each with 1–${MAX_WORDS} sung words and translated words`,
      },
      { status: 400 },
    );
  }

  const chunks: AlignItem[][] = [];
  for (let start = 0; start < items.length; start += ALIGN_CHUNK_SIZE) {
    chunks.push(items.slice(start, start + ALIGN_CHUNK_SIZE));
  }

  const results: { maps: (number[] | null)[]; landed: boolean }[] = [];
  for (let start = 0; start < chunks.length; start += ALIGN_CONCURRENCY) {
    const batch = chunks.slice(start, start + ALIGN_CONCURRENCY);
    results.push(...(await Promise.all(batch.map(alignChunkWithSplit))));
  }

  // Nothing came back at all: say so, so the client retries on a later visit
  // instead of keeping the character-share fallback for this song for good.
  // The cause names the layer that failed (sdk-config-missing = the SDK found
  // no credentials anywhere; model-transport = the gateway was unreachable or
  // every chunk failed) — no secrets, just enough to diagnose from outside.
  if (!results.some((result) => result.landed)) {
    return Response.json(
      {
        error: "Word alignment unavailable",
        cause:
          getZaiConfigOrigin() === "none"
            ? "sdk-config-missing"
            : "model-transport",
      },
      { status: 502, headers: { "cache-control": "no-store" } },
    );
  }

  return Response.json(
    { maps: results.flatMap((result) => result.maps) },
    { headers: { "cache-control": "no-store" } },
  );
}
