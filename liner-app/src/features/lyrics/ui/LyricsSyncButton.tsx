import { useCallback, useEffect, useRef, useState } from "react";
import { CheckFill, Refresh1Line } from "@mingcute/react";
import { Notch } from "@/shared/ui";
import logo from "@/assets/logo.svg";
import { useLyricsStore, type LyricsProviderOption } from "../store/lyricsStore";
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
// per-track invalidation. Consumers render their own shell around it.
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
