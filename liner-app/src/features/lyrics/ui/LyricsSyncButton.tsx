import { useCallback, useEffect, useRef, useState } from "react";
import { CheckFill, Refresh1Line } from "@mingcute/react";
import { Notch } from "@/shared/ui";
import logo from "@/assets/logo.svg";
import { useLyricsStore, type LyricsProviderOption } from "../store/lyricsStore";
import { lyricsCache } from "../store/lyricsCache";
import { linerDb, type CachedLyricsRecord } from "@/shared/storage";
import { getApiBaseUrl } from "@/shared/api/baseUrl";
import { usePlayerStore } from "@/features/player/store/playerStore";
import { useTranslation } from "@/languages";
import type { LyricsCandidate } from "@/shared/contracts/lyrics";

// The lyrics sync engine: when the loaded lyrics carry no timing, the site
// offers "Liner Sync". It talks to the site's own lyrics-sync engine
// (/api/lyrics-sync), which converts Evi's word-timed lines (or an LRCLIB
// fallback) into a richsync candidate and can queue Evi's own sync workers
// for tracks nobody has timed yet. The synced result is injected as a regular
// provider so the whole lyrics pipeline treats it like any other.
//
// UI: the fullscreen player's top-right corner pill — the small Liner logo
// next to the name (the owner's spec). It replaced the AI Translate corner
// pill, and only exists while the lyrics are not on sync.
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

function buildSyncOption(content: string): LyricsProviderOption {
  return {
    provider: SYNC_PROVIDER_NAME,
    syncLevel: "word_level",
    quality: 95,
    candidate: buildCandidate(content),
  };
}

function cacheSyncedLyrics(content: string, trackId: string): void {
  const option = buildSyncOption(content);
  // Keep the in-memory cache in step: fetchLyricsForTrack prefers it over the
  // DB record, so a stale lrclib item would hide Evi Sync on the next load.
  lyricsCache.set(trackId, option.candidate, [option]);
  try {
    const record: CachedLyricsRecord = {
      trackId,
      syncLevel: "word_level",
      quality: 95,
      activeProvider: SYNC_PROVIDER_NAME,
      availableProviders: [option],
      rawLyrics: content,
      rawFormat: "richsync",
      candidate: option.candidate,
      // the user asked for this text explicitly: a later server refresh must
      // not downgrade it back to the provider waterfall's answer
      userLocked: true,
      lastCheckedAt: Date.now(),
      updatedAt: Date.now(),
    };
    void linerDb.putLyrics(record);
  } catch {
    // cache is an optimisation, never a requirement
  }
}

function injectSyncedLyrics(content: string, trackId: string): void {
  // A sync can finish while the user is listening to another track: the
  // visible lyrics store belongs to that other track, so only the cache is
  // written then (coming back to this track loads it from there).
  if (usePlayerStore.getState().currentTrack?.id !== trackId) {
    cacheSyncedLyrics(content, trackId);
    return;
  }
  const option = buildSyncOption(content);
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
  cacheSyncedLyrics(content, trackId);
}

// Visible while the track can still be UPGRADED to a better sync. The parsed
// lines the canvas draws are the source of truth — a provider can CLAIM word/
// line timing while the text that came back is plain (nothing ever moves),
// and the pill must show for that. A sheet that glows line by line can still
// be upgraded to word timing, so only real word parts hide the pill: at least
// two words of a line individually timed (a single timed block per line is
// just the whole line glowing, not word sync). No lyrics at all also counts:
// the engine can still find timed lines somewhere else.
export function useLyricsSyncAvailable(): boolean {
  const availableProviders = useLyricsStore((s) => s.availableProviders);
  const braccatoLyrics = useLyricsStore((s) => s.braccatoLyrics);
  const lyricsLoading = useLyricsStore((s) => s.lyricsLoading);
  const instrumental = useLyricsStore((s) => s.instrumental);
  const trackId = usePlayerStore((s) => Boolean(s.currentTrack?.id));

  const isSynced =
    braccatoLyrics.some((l) => {
      const timedParts = (l.parts ?? []).filter(
        (part) =>
          (part.durationMs ?? 0) > 0 &&
          typeof part.words === "string" &&
          part.words.trim() !== "",
      );
      return timedParts.length >= 2;
    }) ||
    availableProviders.some((p) => p.provider === SYNC_PROVIDER_NAME);

  return Boolean(trackId) && !lyricsLoading && !instrumental && !isSynced;
}

// The whole engine as one hook: state machine, POST + queued-job polling,
// per-track run tracking. Consumers render their own shell around it.
function useLyricsSyncEngine(): {
  trackId: string | null;
  syncAvailable: boolean;
  state: SyncState;
  position: number | null;
  startSync: () => void;
} {
  const [state, setState] = useState<SyncState>("idle");
  const [position, setPosition] = useState<number | null>(null);
  const pollRef = useRef<number | null>(null);
  const runIdRef = useRef(0);
  // The run that may still be polling, even while another track is on screen.
  const runRef = useRef<{
    trackId: string;
    runId: number;
    state: SyncState;
    position: number | null;
  } | null>(null);

  const trackId = usePlayerStore((s) => s.currentTrack?.id ?? null);
  const syncAvailable = useLyricsSyncAvailable();

  const stopPolling = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(() => stopPolling, [stopPolling]);

  // Publish a run state to the pill ONLY while that run's track is the one on
  // screen. A background run keeps its state in runRef and shows it again
  // when the user comes back to the track.
  const publish = useCallback(
    (runTrackId: string, next: SyncState, nextPosition?: number | null) => {
      const run = runRef.current;
      if (run && run.trackId === runTrackId) {
        run.state = next;
        if (nextPosition !== undefined) run.position = nextPosition;
      }
      if (usePlayerStore.getState().currentTrack?.id === runTrackId) {
        setState(next);
        if (nextPosition !== undefined) setPosition(nextPosition);
      }
    },
    [],
  );

  // A track change must NOT cancel an in-flight sync (the queued Evi job keeps
  // working server-side): coming back to the track restores its run state
  // instead of making the user click Liner Sync again.
  useEffect(() => {
    const run = runRef.current;
    if (run && run.trackId === trackId) {
      setState(run.state);
      setPosition(run.position);
    } else {
      setState("idle");
      setPosition(null);
    }
  }, [trackId]);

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

  const startSync = useCallback(async () => {
    const track = usePlayerStore.getState().currentTrack;
    if (!track?.id || !track.title || !track.artists) return;
    const runTrackId = track.id;
    const runId = ++runIdRef.current;
    stopPolling();
    runRef.current = {
      trackId: runTrackId,
      runId,
      state: "working",
      position: null,
    };
    setState("working");
    setPosition(null);

    // A run is superseded when a newer one starts, but a track change alone
    // never supersedes it.
    const current = () => runRef.current?.runId === runId;
    const applyAnswer = (answer: EngineAnswer): boolean => {
      if (!current()) return true; // superseded run, abort silently
      if (answer.status === "synced" && answer.format === "richsync" && answer.content) {
        injectSyncedLyrics(answer.content, runTrackId);
        stopPolling();
        publish(runTrackId, "success", null);
        return true;
      }
      return false;
    };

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
        publish(runTrackId, "failed");
        return;
      }
      const answer = (await res.json()) as EngineAnswer;
      if (applyAnswer(answer)) return;

      if (answer.status === "queued") {
        const pollTitle = answer.song?.title ?? track.title;
        const pollArtist = answer.song?.artist ?? track.artists;
        publish(runTrackId, "working", answer.position ?? null);
        let attempts = 0;
        pollRef.current = window.setInterval(async () => {
          attempts += 1;
          if (attempts > POLL_MAX_ATTEMPTS || !current()) {
            stopPolling();
            if (current()) publish(runTrackId, "failed");
            return;
          }
          try {
            const pollRes = await fetch(
              `${getApiBaseUrl()}/api/lyrics-sync?title=${encodeURIComponent(pollTitle)}&artist=${encodeURIComponent(pollArtist)}${track.durationMs ? `&durationMs=${track.durationMs}` : ""}`,
              { credentials: "include" },
            );
            if (!pollRes.ok) return;
            const pollAnswer = (await pollRes.json()) as EngineAnswer;
            if (pollAnswer.status === "synced" && applyAnswer(pollAnswer)) {
              return;
            }
            // the engine only says not_found when Evi has nothing queued or
            // timed AND LRCLIB came up empty — waiting longer won't help
            if (pollAnswer.status === "not_found") {
              stopPolling();
              publish(runTrackId, "none");
              return;
            }
          } catch {
            // transient network hiccup — keep polling
          }
        }, POLL_INTERVAL_MS);
        return;
      }

      if (answer.status === "not_found") publish(runTrackId, "none");
      else if (answer.status === "unavailable") publish(runTrackId, "unavailable");
      else publish(runTrackId, "failed");
    } catch {
      publish(runTrackId, "failed");
    }
  }, [publish, stopPolling]);

  return { trackId, syncAvailable, state, position, startSync };
}

// The fullscreen player's top-right corner notch: the small Liner logo beside
// "Liner Sync". Mounted while the lyrics can still be upgraded to word timing
// — untimed, line-glowing or fake-synced sheets — and hidden once real word
// timing loads (including our own result). Clicking runs the engine; while a
// queued Evi job works, the label follows the state.
export function LinerSyncPill() {
  const { t } = useTranslation();
  const { trackId, syncAvailable, state, position, startSync } =
    useLyricsSyncEngine();

  if (!trackId || !syncAvailable) return null;

  const label =
    state === "success"
      ? t("player.sync_lyrics_done")
      : state === "working"
        ? position !== null
          ? t("player.sync_lyrics_queued")
          : t("player.sync_lyrics_working")
        : state === "failed"
          ? t("player.sync_lyrics_failed")
          : state === "none"
            ? t("player.sync_lyrics_none")
            : state === "unavailable"
              ? t("player.sync_lyrics_unavailable")
              : "Liner Sync";

  return (
    <Notch align="end" tone="glass" blur>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          e.currentTarget.blur();
          if (state === "idle") void startSync();
        }}
        aria-label={label}
        title={label}
        data-no-window-drag
        className="inline-flex h-[26px] cursor-pointer select-none items-center gap-[6px] rounded-control border-none bg-transparent px-[9px] text-[12px] font-[600] leading-none tracking-wide text-white/70 transition-colors duration-200 hover:bg-white/10 hover:text-white active:scale-[0.95]"
      >
        {state === "working" ? (
          <Refresh1Line size={12} className="animate-spin" aria-hidden />
        ) : state === "success" ? (
          <CheckFill size={12} aria-hidden />
        ) : (
          <img
            src={logo}
            alt=""
            aria-hidden
            draggable={false}
            className="h-[11px] w-auto select-none"
          />
        )}
        <span className="relative">{label}</span>
      </button>
    </Notch>
  );
}
