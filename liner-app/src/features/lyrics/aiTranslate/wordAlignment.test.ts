import type { Lyric } from "@braccato/parsers";
import { describe, expect, it } from "vitest";
import { buildLines } from "../canvas/buildLines";
import { sungWordsOf, translationWords } from "./wordAlignment";

const richsync: Lyric = {
  startTimeMs: 1000,
  words: "Hello world",
  durationMs: 1000,
  parts: [
    { startTimeMs: 1000, words: "Hello ", durationMs: 500 },
    { startTimeMs: 1500, words: "world", durationMs: 500 },
  ],
};

const lineSynced: Lyric = {
  startTimeMs: 1000,
  words: "Hello world",
  durationMs: 1000,
  parts: [
    { startTimeMs: 1000, words: "Hello ", durationMs: 0 },
    { startTimeMs: 1050, words: "world", durationMs: 0 },
  ],
};

describe("sungWordsOf", () => {
  it("returns the sung words of a word-timed line in order", () => {
    expect(sungWordsOf(richsync)).toEqual(["Hello", "world"]);
  });

  it("returns null for line-synced lines, which have no word timing", () => {
    expect(sungWordsOf(lineSynced)).toBeNull();
  });

  it("returns null for instrumental lines and lines without parts", () => {
    expect(sungWordsOf({ ...richsync, isInstrumental: true })).toBeNull();
    expect(sungWordsOf({ startTimeMs: 0, words: "x", durationMs: 0 })).toBeNull();
  });

  it("leaves out background vocals", () => {
    const withBackground: Lyric = {
      ...richsync,
      parts: [
        ...(richsync.parts ?? []),
        { startTimeMs: 2000, words: "ooh", durationMs: 300, isBackground: true },
      ],
    };
    expect(sungWordsOf(withBackground)).toEqual(["Hello", "world"]);
  });
});

describe("translationWords", () => {
  it("splits on whitespace the way the canvas subtitle does", () => {
    expect(translationWords("  Bonjour  le monde ")).toEqual([
      "Bonjour",
      "le",
      "monde",
    ]);
    expect(translationWords("   ")).toEqual([]);
  });
});

describe("buildLines word maps", () => {
  it("carries a word map onto a word-timed line", () => {
    const lyrics: Lyric[] = [
      {
        ...richsync,
        translation: { text: "Bonjour monde", lang: "fr", wordMap: [0, 1] },
      } as Lyric,
    ];
    expect(buildLines(lyrics).lines[0].subtitleMap).toEqual([0, 1]);
  });

  it("ignores a word map on a line-synced line", () => {
    const lyrics: Lyric[] = [
      {
        ...lineSynced,
        translation: { text: "Bonjour monde", lang: "fr", wordMap: [0, 1] },
      } as Lyric,
    ];
    expect(buildLines(lyrics).lines[0].subtitleMap).toBeNull();
  });

  it("has no map when the translation has none", () => {
    const lyrics: Lyric[] = [
      { ...richsync, translation: { text: "Bonjour monde", lang: "fr" } },
    ];
    expect(buildLines(lyrics).lines[0].subtitleMap).toBeNull();
  });
});
