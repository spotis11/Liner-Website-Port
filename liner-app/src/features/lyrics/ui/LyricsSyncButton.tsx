import { useCallback, useEffect, useRef, useState } from "react";
import { CheckFill, Refresh1Line } from "@mingcute/react";
import { useLyricsStore, type LyricsProviderOption } from "../store/lyricsStore";
import { linerDb, type CachedLyricsRecord } from "@/shared/storage";
import { getApiBaseUrl } from "@/shared/api/baseUrl";
import { usePlayerStore } from "@/features/player/store/playerStore";
import { useTranslation } from "@/languages";
import type { LyricsCandidate } from "@/shared/contracts/lyrics";
import { cn } from "@/shared/lib";

// The "Sync lyrics" action: shown only while the loaded lyrics carry no sync
// (plain text) or no lyrics at all. Talks to the site's own lyrics-sync
// engine (/api/lyrics-sync), which converts Evi's word-timed lines (or an
// LRCLIB fallback) into a richsync candidate and can queue Evi's own sync
// workers for tracks nobody has timed yet. The synced result is injected as a
// regular provider so the whole lyrics pipeline treats it like any other.
export const SYNC_PROVIDER_NAME = "Evi Sync";

type SyncState =
  | "idle"
  | "working"
  | "success"
  | "failed"
  | "none"
  | "unavailable";

const POLL_INTERVAL_MS = 4000;
const POLL_MAX_ATTEMPTS = 24;
const TRANSIENT_RESET_MS = 4000;

interface EngineAnswer {
  status: "synced" | "queued" | "not_found" | "unavailable";
  provider?: string;
  format?: "richsync";
  content?: string;
  position?: number;
  song?: { title: string; artist: string };
}

function buildCandidate(content: string): LyricsCandidate {
  return {
    provider: SYNC_PROVIDER_NAME,
    lyrics: { format: "richsync", content },
    contentKind: "word_synced",
    syncLevel: "word_level",
    quality: {
      total: 95,
      match: 90,
      content: 85,
      sync: 95,
      source: 90,
      reasons: ["evi sync engine"],
    },
  };
}

function injectSyncedLyrics(content: string, trackId: string): void {
  const candidate = buildCandidate(content);
  const option: LyricsProviderOption = {
    provider: SYNC_PROVIDER_NAME,
    syncLevel: "word_level",
    quality: 95,
    candidate,
  };
  const store = useLyricsStore.getState();
  store.setLyricsState({
    availableProviders: [
      ...store.availableProviders.filter(
        (p) => p.provider !== SYNC_PROVIDER_NAME,
      ),
      option,
    ],
  });
  useLyricsStore.getState().selectProvider(SYNC_PROVIDER_NAME);

  // best effort: persist the synced candidate so the next visit to this track
  // loads it straight from the lyrics cache instead of re-syncing
  try {
    const record: CachedLyricsRecord = {
      trackId,
      syncLevel: "word_level",
      quality: 95,
      activeProvider: SYNC_PROVIDER_NAME,
      availableProviders: [option],
      rawLyrics: content,
      rawFormat: "richsync",
      candidate,
      lastCheckedAt: Date.now(),
      updatedAt: Date.now(),
    };
    void linerDb.putLyrics(record);
  } catch {
    // cache is an optimisation, never a requirement
  }
}

// Visible only while the track has no usable sync: the active provider is
// plain (or there is no provider data at all and the parsed text never moves).
// Lives on the notch controls so the group is mounted/unmounted cleanly.
export function useLyricsSyncAvailable(): boolean {
  const availableProviders = useLyricsStore((s) => s.availableProviders);
  const activeProvider = useLyricsStore((s) => s.activeProvider);
  const braccatoLyrics = useLyricsStore((s) => s.braccatoLyrics);
  const lyricsLoading = useLyricsStore((s) => s.lyricsLoading);
  const instrumental = useLyricsStore((s) => s.instrumental);
  const trackId = usePlayerStore((s) => Boolean(s.currentTrack?.id));

  const current =
    availableProviders.find((p) => p.provider === activeProvider) ??
    availableProviders[0];
  const isSynced = current
    ? current.syncLevel !== "plain"
    : braccatoLyrics.some((l) => (l.startTimeMs ?? 0) > 0);

  return Boolean(trackId) && !lyricsLoading && !instrumental && !isSynced;
}

export function LyricsSyncButton() {
  const { t } = useTranslation();
  const [state, setState] = useState<SyncState>("idle");
  const [position, setPosition] = useState<number | null>(null);
  const pollRef = useRef<number | null>(null);
  const runIdRef = useRef(0);

  const trackId = usePlayerStore((s) => s.currentTrack?.id ?? null);
  const syncAvailable = useLyricsSyncAvailable();

  const stopPolling = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(() => stopPolling, [stopPolling]);

  // a track change or a sync arriving from elsewhere invalidates any run
  useEffect(() => {
    runIdRef.current += 1;
    stopPolling();
    setState("idle");
    setPosition(null);
  }, [trackId, stopPolling]);

  useEffect(() => {
    if (state !== "failed" && state !== "none" && state !== "unavailable") {
      return;
    }
    const timer = window.setTimeout(
      () => setState("idle"),
      TRANSIENT_RESET_MS,
    );
    return () => window.clearTimeout(timer);
  }, [state]);

  const applyAnswer = useCallback(
    (answer: EngineAnswer, runId: number): boolean => {
      if (runId !== runIdRef.current) return true; // stale run, abort silently
      if (answer.status === "synced" && answer.format === "richsync" && answer.content) {
        injectSyncedLyrics(answer.content, trackId ?? "");
        stopPolling();
        setState("success");
        return true;
      }
      return false;
    },
    [stopPolling, trackId],
  );

  const startSync = useCallback(async () => {
    const track = usePlayerStore.getState().currentTrack;
    if (!track?.title || !track?.artists) return;
    const runId = ++runIdRef.current;
    stopPolling();
    setState("working");
    setPosition(null);

    try {
      const res = await fetch(`${getApiBaseUrl()}/api/lyrics-sync`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: track.title,
          artist: track.artists,
          ...(track.durationMs ? { durationMs: track.durationMs } : {}),
        }),
      });
      if (!res.ok) {
        setState("failed");
        return;
      }
      const answer = (await res.json()) as EngineAnswer;
      if (applyAnswer(answer, runId)) return;

      if (answer.status === "queued") {
        const pollTitle = answer.song?.title ?? track.title;
        const pollArtist = answer.song?.artist ?? track.artists;
        setPosition(answer.position ?? null);
        let attempts = 0;
        pollRef.current = window.setInterval(async () => {
          attempts += 1;
          if (attempts > POLL_MAX_ATTEMPTS || runId !== runIdRef.current) {
            stopPolling();
            if (runId === runIdRef.current) setState("failed");
            return;
          }
          try {
            const pollRes = await fetch(
              `${getApiBaseUrl()}/api/lyrics-sync?title=${encodeURIComponent(pollTitle)}&artist=${encodeURIComponent(pollArtist)}${track.durationMs ? `&durationMs=${track.durationMs}` : ""}`,
              { credentials: "include" },
            );
            if (!pollRes.ok) return;
            const pollAnswer = (await pollRes.json()) as EngineAnswer;
            if (pollAnswer.status === "synced" && applyAnswer(pollAnswer, runId)) {
              return;
            }
            // the engine only says not_found when Evi has nothing queued or
            // timed AND LRCLIB came up empty — waiting longer won't help
            if (pollAnswer.status === "not_found") {
              stopPolling();
              if (runId === runIdRef.current) setState("none");
              return;
            }
          } catch {
            // transient network hiccup — keep polling
          }
        }, POLL_INTERVAL_MS);
        return;
      }

      if (answer.status === "not_found") setState("none");
      else if (answer.status === "unavailable") setState("unavailable");
      else setState("failed");
    } catch {
      setState("failed");
    }
  }, [applyAnswer, stopPolling]);

  if (!trackId || !syncAvailable) return null;
  if (state === "success") {
    return (
      <div className="flex">
        <span
          className="w-[26px] h-[26px] min-w-[26px] min-h-[26px] rounded-control flex items-center justify-center text-white"
          aria-label={t("player.sync_lyrics_done")}
          title={t("player.sync_lyrics_done")}
        >
          <CheckFill size={14} />
        </span>
      </div>
    );
  }

  const label =
    state === "working"
      ? position !== null
        ? t("player.sync_lyrics_queued")
        : t("player.sync_lyrics_working")
      : state === "failed"
        ? t("player.sync_lyrics_failed")
        : state === "none"
          ? t("player.sync_lyrics_none")
          : state === "unavailable"
            ? t("player.sync_lyrics_unavailable")
            : t("player.sync_lyrics");

  return (
    <div className="flex">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          e.currentTarget.blur();
          if (state === "idle") void startSync();
        }}
        aria-label={label}
        title={label}
        className={cn(
          ICON_SYNC_BUTTON,
          "transition-all border-none bg-transparent cursor-pointer",
          state !== "idle" && "text-white",
        )}
      >
        <Refresh1Line
          size={13}
          className={cn(state === "working" && "animate-spin")}
        />
      </button>
    </div>
  );
}

// matches the notch controls' icon button sizing (ICON_BUTTON there is local;
// re-declared to keep this file free of cross-module style imports)
const ICON_SYNC_BUTTON =
  "w-[26px] h-[26px] min-w-[26px] min-h-[26px] rounded-control flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 active:scale-95";
