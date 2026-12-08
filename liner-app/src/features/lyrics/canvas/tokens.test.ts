import { describe, expect, it } from "vitest";
import { splitSyllables, tokenize } from "./tokens";

describe("splitSyllables", () => {
  it("keeps space-separated words whole", () => {
    expect(splitSyllables("hello")).toEqual(["hello"]);
    expect(splitSyllables("don't")).toEqual(["don't"]);
  });

  it("splits space-free scripts one syllable at a time", () => {
    expect(splitSyllables("안녕하세요")).toEqual(["안", "녕", "하", "세", "요"]);
    expect(splitSyllables("こんにちは")).toEqual([
      "こ",
      "ん",
      "に",
      "ち",
      "は",
    ]);
    expect(splitSyllables("歌詞テスト")).toEqual([
      "歌",
      "詞",
      "テ",
      "ス",
      "ト",
    ]);
  });

  it("keeps punctuation beside its syllable", () => {
    expect(splitSyllables("안녕!")).toEqual(["안", "녕!"]);
    expect(splitSyllables("(こんにちは)")).toEqual([
      "(こ",
      "ん",
      "に",
      "ち",
      "は)",
    ]);
  });
});

describe("tokenize", () => {
  it("shares one part's duration across syllables by letter count", () => {
    const tokens = tokenize([
      { words: "안녕하세요", startTimeMs: 1000, durationMs: 500 },
    ]);
    expect(tokens.map((t) => t.text)).toEqual(["안", "녕", "하", "세", "요"]);
    expect(tokens[0].startMs).toBe(1000);
    expect(tokens[4].startMs).toBe(1400);
    expect(tokens[4].startMs + tokens[4].durationMs).toBe(1500);
  });

  it("keeps spaces as zero-duration tokens between words", () => {
    const tokens = tokenize([
      { words: "안녕 세계", startTimeMs: 0, durationMs: 400 },
    ]);
    expect(tokens.map((t) => t.text)).toEqual([
      "안",
      "녕",
      " ",
      "세",
      "계",
    ]);
    const space = tokens[2];
    expect(space.space).toBe(true);
    expect(space.durationMs).toBe(0);
  });
});
