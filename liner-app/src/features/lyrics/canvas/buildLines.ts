import type { Lyric } from "@braccato/parsers";
import { isRtl } from "./direction";
import { lineSyncedParts, tokenize } from "./tokens";
import type {
  LineAlign,
  LyricLineModel,
  LyricsModel,
  SubtitleTranslation,
} from "./types";

const RICHSYNC_SHIFT_MS = 150;
const LINE_SYNC_SHIFT_MS = 115;
function alignFor(agent: string | undefined): LineAlign {
  if (agent === "v2" || agent === "v3") return "end";
  if (agent === "v1000") return "center";
  return "start";
}

function hasTimedParts(lyrics: Lyric[]): boolean {
  return lyrics.some(
    (line) =>
      !line.isInstrumental &&
      line.parts?.some((part) => part.durationMs !== 0) === true,
  );
}

function subtitleOf(line: Lyric): string | null {
  const text = line.translation?.text ?? null;
  return text && text.trim() ? text.trim() : null;
}

// The Romanize row: a Latin-script transcription of the original line —
// from the AI romanize cache (merged onto the Lyric by
// useCanvasRomanizedLyrics) or straight from a provider that ships its own
// romanization. Previously this data doubled as the subtitle when no
// translation existed; it now always renders as its own row, so a
// translation and the romanization can show together.
function romanizedOf(line: Lyric): string | null {
  const text = line.romanization ?? null;
  return text && text.trim() ? text.trim() : null;
}

// The translation's word map only means something on a word-timed line: a
// line-synced sheet has no real word timing for the map to point at.
function subtitleMapOf(line: Lyric): number[] | null {
  if (line.parts?.some((part) => part.durationMs !== 0) !== true) return null;
  const translation = line.translation as SubtitleTranslation | undefined;
  return translation?.wordMap ?? null;
}

function hasTiming(lyrics: Lyric[]): boolean {
  return lyrics.some((line) => line.startTimeMs !== 0 || line.durationMs !== 0);
}

export function buildLines(lyrics: Lyric[]): LyricsModel {
  const lines = lyrics.map((line, index): LyricLineModel => {
    const words = line.words ?? "";
    const parts =
      line.parts && line.parts.length > 0
        ? line.parts
        : lineSyncedParts(words, line.startTimeMs);
    return {
      startMs: line.startTimeMs,
      durationMs: line.durationMs,
      endMs: line.startTimeMs + line.durationMs,
      nextStartMs: lyrics[index + 1]?.startTimeMs ?? Number.POSITIVE_INFINITY,
      align: alignFor(line.agent),
      rtl: isRtl(words),
      instrumental: Boolean(line.isInstrumental),
      tokens: line.isInstrumental ? [] : tokenize(parts),
      subtitle: subtitleOf(line),
      subtitleMap: subtitleMapOf(line),
      romanized: line.isInstrumental ? null : romanizedOf(line),
    };
  });
  return {
    lines,
    shiftMs: hasTimedParts(lyrics) ? RICHSYNC_SHIFT_MS : LINE_SYNC_SHIFT_MS,
    timed: hasTiming(lyrics),
  };
}
