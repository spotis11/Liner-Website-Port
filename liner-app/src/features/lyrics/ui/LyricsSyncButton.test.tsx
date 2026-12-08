import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { useLyricsStore } from "../store/lyricsStore";
import { usePlayerStore } from "@/features/player/store/playerStore";
import {
  LinerSyncPill,
  SYNC_PROVIDER_NAME,
  useLyricsSyncAvailable,
} from "./LyricsSyncButton";

// jsdom has no ResizeObserver (Notch measures through one)
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverStub);

vi.mock("@/shared/storage", () => ({
  linerDb: { putLyrics: vi.fn(async () => {}) },
}));

let container: HTMLElement;
let root: Root;

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useLyricsStore.setState({
    lyricsLoading: false,
    lyricsError: null,
    braccatoLyrics: [],
    instrumental: false,
    availableProviders: [],
    activeProvider: null,
  });
  usePlayerStore.setState({ currentTrack: null });
});

const untimedLine = {
  startTimeMs: 0,
  durationMs: 0,
  words: "Plain lyrics line",
  parts: [{ words: "Plain lyrics line", durationMs: 0 }],
} as unknown as Parameters<typeof useLyricsStore.setState>[0];

// capture the hook value inside the real tree
let captured: boolean | undefined;
function Probe() {
  captured = useLyricsSyncAvailable();
  return null;
}

function setTrack() {
  usePlayerStore.setState({
    currentTrack: {
      id: "sc:123",
      title: "Pata Pata",
      artists: "Miriam Makeba",
    } as never,
  });
}

describe("useLyricsSyncAvailable", () => {
  it("shows for a provider that CLAIMS sync while the parsed text is plain", () => {
    setTrack();
    useLyricsStore.setState({
      availableProviders: [
        {
          provider: "Musixmatch",
          syncLevel: "word_level",
          quality: 90,
          candidate: {} as never,
        },
      ],
      braccatoLyrics: [untimedLine as never],
    });
    act(() => root.render(<Probe />));
    expect(captured).toBe(true); // the words never move — the pill must show
  });

  it("shows on line timing — the sheet can still be upgraded to word sync", () => {
    setTrack();
    useLyricsStore.setState({
      braccatoLyrics: [
        {
          startTimeMs: 1200,
          durationMs: 0,
          words: "Timed line",
          parts: [],
        } as never,
      ],
    });
    act(() => root.render(<Probe />));
    expect(captured).toBe(true);
  });

  it("shows when a line is one whole timed block (not real word timing)", () => {
    setTrack();
    useLyricsStore.setState({
      braccatoLyrics: [
        {
          startTimeMs: 0,
          durationMs: 0,
          words: "",
          parts: [{ words: "Whole line timed", durationMs: 2500 }],
        } as never,
      ],
    });
    act(() => root.render(<Probe />));
    expect(captured).toBe(true);
  });

  it("hides on word-level timing even with untimed line starts", () => {
    setTrack();
    useLyricsStore.setState({
      braccatoLyrics: [
        {
          startTimeMs: 0,
          durationMs: 0,
          words: "",
          parts: [
            { words: "Word", durationMs: 300 },
            { words: "timed", durationMs: 250 },
          ],
        } as never,
      ],
    });
    act(() => root.render(<Probe />));
    expect(captured).toBe(false);
  });

  it("shows when there are no lyrics at all", () => {
    setTrack();
    act(() => root.render(<Probe />));
    expect(captured).toBe(true);
  });

  it("hides while loading, for instrumentals and without a track", () => {
    setTrack();
    useLyricsStore.setState({ lyricsLoading: true });
    act(() => root.render(<Probe />));
    expect(captured).toBe(false);

    useLyricsStore.setState({ lyricsLoading: false, instrumental: true });
    act(() => root.render(<Probe />));
    expect(captured).toBe(false);

    useLyricsStore.setState({ instrumental: false });
    usePlayerStore.setState({ currentTrack: null });
    act(() => root.render(<Probe />));
    expect(captured).toBe(false);
  });
});

describe("LinerSyncPill", () => {
  it("renders the pill for plain lyrics and hides once synced", () => {
    setTrack();
    useLyricsStore.setState({
      availableProviders: [
        {
          provider: "Musixmatch",
          syncLevel: "word_level",
          quality: 90,
          candidate: {} as never,
        },
      ],
      braccatoLyrics: [untimedLine as never],
    });
    act(() => root.render(<LinerSyncPill />));
    expect(container.textContent).toContain("Liner Sync");
    const logo = container.querySelector("img");
    expect(logo).not.toBeNull();

    // the engine's own result arrives → synced → the pill disappears
    act(() => {
      useLyricsStore.setState({
        availableProviders: [
          {
            provider: SYNC_PROVIDER_NAME,
            syncLevel: "word_level",
            quality: 95,
            candidate: {} as never,
          },
        ],
        braccatoLyrics: [
          { startTimeMs: 900, durationMs: 0, words: "Timed", parts: [] } as never,
        ],
      });
    });
    expect(container.querySelector("button")).toBeNull();
  });
});
