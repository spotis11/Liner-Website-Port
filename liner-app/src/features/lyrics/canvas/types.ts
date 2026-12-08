export type LineAlign = "start" | "end" | "center";

export interface LyricToken {
  text: string;
  startMs: number;
  durationMs: number;
  background: boolean;
  space: boolean;
}

/**
 * A translation as the canvas reads it. `wordMap`, when present, holds one
 * sung-word index per translated word (see aiTranslate/wordAlignment.ts);
 * null or absent means the translation is not aligned to the sung words.
 */
export interface SubtitleTranslation {
  text: string;
  lang: string;
  wordMap?: number[] | null;
}

export interface LyricLineModel {
  startMs: number;
  durationMs: number;
  endMs: number;
  nextStartMs: number;
  align: LineAlign;
  rtl: boolean;
  instrumental: boolean;
  tokens: LyricToken[];
  subtitle: string | null;
  /** sung-word index per subtitle word; null when the subtitle is not aligned */
  subtitleMap: number[] | null;
  /**
   * Latin-script transcription of the original line (Romanize option) —
   * rendered as its own row under the translation subtitle, so a Korean
   * song can show the romanization AND the meaning at the same time.
   */
  romanized: string | null;
}

export interface LyricsModel {
  lines: LyricLineModel[];
  shiftMs: number;
  timed: boolean;
}

export interface PlacedToken {
  token: LyricToken;
  x: number;
  baseline: number;
  width: number;
}

export interface PlacedText {
  text: string;
  x: number;
  baseline: number;
  /** the subtitle row's own script direction — NOT the original line's */
  rtl: boolean;
}

export interface LineLayout {
  line: LyricLineModel;
  top: number;
  height: number;
  tokens: PlacedToken[];
  subtitle: PlacedText[];
  romanized: PlacedText[];
}

export interface LyricsTypography {
  family: string;
  size: number;
  weight: number;
  lineHeight: number;
  paddingY: number;
  paddingX: number;
}
