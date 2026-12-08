import { act } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { useRomanizeStore, romanizeCacheKey } from "./romanizeStore";
import { useCanvasRomanizedLyrics } from "./useCanvasRomanizedLyrics";
import { buildLines } from "../canvas/buildLines";
import type { Lyric } from "@braccato/parsers";

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  useRomanizeStore.setState({ enabled: true, cache: {}, pendingKey: null });
});

const TRACK = "yt:gangnam";

function romanizeSheet(lines: string[]) {
  act(() => {
    useRomanizeStore.getState().cacheRomanization(romanizeCacheKey(TRACK), lines);
  });
}

let captured: Lyric[] = [];
function Probe({ base }: { base: Lyric[] }) {
  captured = useCanvasRomanizedLyrics(base);
  return null;
}

function mount(base: Lyric[], trackId: string | null = TRACK) {
  let root: Root | null = null;
  const container = document.createElement("div");
  act(() => {
    useLyricsTrackIdState(trackId);
    root = createRoot(container);
    root.render(<Probe base={base} />);
  });
  return () =>
    act(() => {
      root?.unmount();
      container.remove();
    });
}

// the hook reads the lyrics track id from the lyrics store — set it directly
import { useLyricsStore } from "../store/lyricsStore";
function useLyricsTrackIdState(trackId: string | null) {
  useLyricsStore.setState({ currentLyricsTrackId: trackId });
}

const koreanLine: Lyric = {
  startTimeMs: 1000,
  durationMs: 2000,
  words: "오빤 강남스타일",
  parts: [],
} as unknown as Lyric;

describe("useCanvasRomanizedLyrics", () => {
  it("merges the Latin transcription onto non-Latin lines", () => {
    romanizeSheet(["Oppan Gangnam Style"]);
    const unmount = mount([koreanLine]);
    expect(captured[0].romanization).toBe("Oppan Gangnam Style");
    unmount();
  });

  it("keeps provider-supplied romanization untouched", () => {
    romanizeSheet(["AI guess"]);
    const providerLine = {
      ...koreanLine,
      romanization: "oppa kangnam seutail",
    } as unknown as Lyric;
    const unmount = mount([providerLine]);
    expect(captured[0].romanization).toBe("oppa kangnam seutail");
    unmount();
  });

  it("skips a romanization that just repeats the original line", () => {
    romanizeSheet(["오빤 강남스타일"]);
    const unmount = mount([koreanLine]);
    expect(captured[0].romanization).toBeUndefined();
    unmount();
  });

  it("skips a 'romanization' that is still not Latin script", () => {
    romanizeSheet(["강남스타일!"]);
    const unmount = mount([koreanLine]);
    expect(captured[0].romanization).toBeUndefined();
    unmount();
  });

  it("returns the input untouched when disabled or the sheet is stale", () => {
    romanizeSheet(["Oppan Gangnam Style"]);
    act(() => useRomanizeStore.setState({ enabled: false }));
    const unmount1 = mount([koreanLine]);
    expect(captured[0].romanization).toBeUndefined();
    unmount1();
    act(() => useRomanizeStore.setState({ enabled: true }));
    const stale = mount([koreanLine, { ...koreanLine }], TRACK);
    expect(captured[0].romanization).toBeUndefined(); // 2 lines ≠ 1 cached
    stale();
    const noTrack = mount([koreanLine], null);
    expect(captured[0].romanization).toBeUndefined();
    noTrack();
  });
});

describe("buildLines romanized field", () => {
  it("carries the romanization as its own row, translation stays the subtitle", () => {
    const line = {
      ...koreanLine,
      translation: { text: "I'm a Gangnam Style", lang: "en" },
      romanization: "Oppan Gangnam Style",
    } as unknown as Lyric;
    const model = buildLines([line]);
    expect(model.lines[0].subtitle).toBe("I'm a Gangnam Style");
    expect(model.lines[0].romanized).toBe("Oppan Gangnam Style");
  });

  it("is null for instrumental gaps", () => {
    const gap = { ...koreanLine, isInstrumental: true } as unknown as Lyric;
    const model = buildLines([gap]);
    expect(model.lines[0].romanized).toBeNull();
  });
});
