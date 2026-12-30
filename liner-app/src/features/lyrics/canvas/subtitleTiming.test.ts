import { describe, expect, it } from "vitest";
import {
  charShareSlots,
  isWordMap,
  mappedSlots,
  subtitleSlots,
} from "./subtitleTiming";
import type { LyricLineModel } from "./types";

// sung words at 1000, 1500, 2000 ms — 500 ms each
const units = [
  { startMs: 1000, durationMs: 500 },
  { startMs: 1500, durationMs: 500 },
  { startMs: 2000, durationMs: 500 },
];

function line(overrides: Partial<LyricLineModel> = {}): LyricLineModel {
  return {
    startMs: 1000,
    durationMs: 1500,
    endMs: 2500,
    nextStartMs: 3000,
    align: "start",
    rtl: false,
    instrumental: false,
    tokens: [
      { text: "Hello", startMs: 1000, durationMs: 500, background: false, space: false },
      { text: " ", startMs: 0, durationMs: 0, background: false, space: true },
      { text: "world", startMs: 1500, durationMs: 500, background: false, space: false },
      { text: " ", startMs: 0, durationMs: 0, background: false, space: true },
      { text: "again", startMs: 2000, durationMs: 500, background: false, space: false },
    ],
    subtitle: "Bonjour le monde",
    subtitleMap: null,
    romanized: null,
    ...overrides,
  };
}

describe("charShareSlots", () => {
  it("spreads words across the span by character count, in order", () => {
    const slots = charShareSlots(["ab", "cdef"], 1000, 600);
    // 2 + 4 = 6 chars over 600 ms: 200 ms then 400 ms
    expect(slots[0]).toEqual({ startMs: 1000, durationMs: 200 });
    expect(slots[1].startMs).toBeCloseTo(1200);
    expect(slots[1].durationMs).toBeCloseTo(400);
  });

  it("never returns a zero-length slot", () => {
    const slots = charShareSlots(["a", "b"], 0, 0);
    expect(slots.every((slot) => slot.durationMs >= 1)).toBe(true);
  });
});

describe("isWordMap", () => {
  it("accepts one nondecreasing in-range index per word", () => {
    expect(isWordMap([0, 0, 1, 2], 4, 3)).toBe(true);
  });

  it("rejects wrong length, decreasing, out-of-range and non-integer entries", () => {
    expect(isWordMap([0, 1], 3, 3)).toBe(false);
    expect(isWordMap([1, 0], 2, 3)).toBe(false);
    expect(isWordMap([0, 3], 2, 3)).toBe(false);
    expect(isWordMap([0, 1.5], 2, 3)).toBe(false);
    expect(isWordMap([0, "1"], 2, 3)).toBe(false);
    expect(isWordMap(null, 1, 3)).toBe(false);
  });
});

describe("mappedSlots", () => {
  it("sweeps each translated word during the sung word it is mapped to", () => {
    const slots = mappedSlots(["Bonjour", "le", "monde"], [0, 1, 2], units);
    expect(slots).not.toBeNull();
    expect(slots?.[0].startMs).toBe(1000);
    expect(slots?.[1].startMs).toBe(1500);
    expect(slots?.[2].startMs).toBe(2000);
  });

  it("splits one sung word's span across the translated words that share it", () => {
    // "le" and "monde" both sit on the second sung word (1500 ms, 500 ms long)
    const slots = mappedSlots(["Bonjour", "le", "monde"], [0, 1, 1], units);
    expect(slots).not.toBeNull();
    const [, le, monde] = slots ?? [];
    expect(le.startMs).toBe(1500);
    expect(le.startMs + le.durationMs).toBeCloseTo(monde.startMs);
    expect(monde.startMs + monde.durationMs).toBeCloseTo(2000);
  });

  it("returns null when the map does not fit the words or the timing", () => {
    expect(mappedSlots(["a", "b"], [0], units)).toBeNull();
    expect(mappedSlots(["a", "b"], [2, 1], units)).toBeNull();
    expect(
      mappedSlots(["a"], [0], [{ startMs: 0, durationMs: 0 }]),
    ).toBeNull();
  });
});

describe("subtitleSlots", () => {
  it("uses the word map when it is valid", () => {
    const withMap = line({ subtitleMap: [0, 1, 2] });
    const slots = subtitleSlots(withMap, ["Bonjour", "le", "monde"]);
    expect(slots.map((slot) => slot.startMs)).toEqual([1000, 1500, 2000]);
  });

  it("falls back to char-share when there is no map", () => {
    const words = ["Bonjour", "le", "monde"];
    expect(subtitleSlots(line(), words)).toEqual(
      charShareSlots(words, 1000, 1500),
    );
  });

  it("falls back to char-share when the map is invalid for these words", () => {
    const broken = line({ subtitleMap: [0, 9, 2] });
    const words = ["Bonjour", "le", "monde"];
    expect(subtitleSlots(broken, words)).toEqual(
      charShareSlots(words, 1000, 1500),
    );
  });

  it("sweeps over the sung span, not a line duration stretched by the gap", () => {
    // provider line duration runs to the next line (4000 ms) but the last
    // sung word ends at 2500 ms — the translation must finish with the vocal
    const gapped = line({ durationMs: 4000, endMs: 5000, nextStartMs: 5000 });
    const words = ["Bonjour", "le", "monde"];
    const slots = subtitleSlots(gapped, words);
    const last = slots[slots.length - 1];
    expect(last.startMs + last.durationMs).toBeCloseTo(2500);
    expect(slots[0].startMs).toBe(1000);
  });

  it("keeps the whole-line span on line-synced sheets (untimed tokens)", () => {
    const untimed = line({
      tokens: [
        { text: "Hello", startMs: 1000, durationMs: 0, background: false, space: false },
        { text: "world", startMs: 1050, durationMs: 0, background: false, space: false },
      ],
    });
    const words = ["Bonjour", "le", "monde"];
    expect(subtitleSlots(untimed, words)).toEqual(
      charShareSlots(words, 1000, 1500),
    );
  });
});
