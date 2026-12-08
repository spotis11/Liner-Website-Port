import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { usePlayerStore } from "../store/playerStore";
import { Notch } from "@/shared/ui";
import { FullscreenTopNotch } from "./FullscreenTopNotch";
import { LyricsNotchStatus } from "./LyricsNotchStatus";
import { FullscreenFrameGlass } from "./FullscreenFrameGlass";
import {
  useLyricsStore,
  LyricsNotchControls,
  LinerSyncPill,
  useCanvasTranslatedLyrics,
  useCanvasRomanizedLyrics,
} from "@/features/lyrics";
import { AnimatePresence, motion } from "framer-motion";
import { PlayerUiElements } from "./PlayerUiElements";
import { DownLine, Music2Fill } from "@mingcute/react";
import { preloadCoverArt, useCoverSrc } from "@/features/covers";
import KawarpWrapper from "./KawarpWrapper";
import { CanvasLyricsView } from "./CanvasLyricsView";
import { useCoverTone } from "../hooks/useCoverTone";
import { SpectrumVisualizer } from "@/features/visualizer";
import { useTranslation } from "@/languages";
import { useSettledLyricsLayout } from "../hooks/useSettledLyricsLayout";

const KAWARP_FADE_IN_MS = 600;

// the lyrics pane and the player column glide together when the pill toggles
const LYRICS_TOGGLE_TRANSITION = {
  duration: 0.5,
  ease: [0.32, 0.72, 0, 1] as const,
};

// lyrics on/off persists across visits (website-port fork feature)
const LYRICS_VISIBLE_STORAGE_KEY = "liner.fullscreen.lyricsVisible";

function readStoredLyricsVisible(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(LYRICS_VISIBLE_STORAGE_KEY) !== "0";
  } catch {
    return true;
  }
}

function writeStoredLyricsVisible(value: boolean): void {
  try {
    window.localStorage.setItem(LYRICS_VISIBLE_STORAGE_KEY, value ? "1" : "0");
  } catch {}
}

export interface FullscreenPlayerProps {
  effectsReady?: boolean;
  onClose: () => void;
}

export function FullscreenPlayer({
  effectsReady = true,
  onClose,
}: FullscreenPlayerProps) {
  const { t } = useTranslation();
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const nextCoverUrl = usePlayerStore(
    (s) => s.queue[s.currentIndex + 1]?.coverUrl,
  );
  const coverUrl = currentTrack?.coverUrl;
  const kawarpSrc = useCoverSrc(coverUrl);
  // visualizer tint follows the cover (useCoverTone — PR #343 barColor)
  const coverBarColor = useCoverTone(coverUrl);

  useEffect(() => {
    if (!currentTrack) {
      onClose();
    }
  }, [currentTrack, onClose]);

  const {
    braccatoLyrics,
    lyricsLoading,
    lyricsError,
    plainLyrics,
    instrumental,
    availableProviders,
    currentLyricsTrackId,
  } = useLyricsStore();

  const onError = useCallback((err: Error) => {
    console.error("kawarp load error:", err);
  }, []);

  const [kawarpShown, setKawarpShown] = useState(false);
  const onKawarpLoad = useCallback(() => {
    setTimeout(() => setKawarpShown(true), KAWARP_FADE_IN_MS);
  }, []);

  useEffect(() => {
    void preloadCoverArt(coverUrl);
    void preloadCoverArt(nextCoverUrl);
  }, [coverUrl, nextCoverUrl]);

  // AI translations merged into the line models — the canvas draws them as
  // per-line subtitles, the same way upstream renders native translations
  const translatedLyrics = useCanvasTranslatedLyrics();
  // Romanize merged on top of the translations — the canvas draws it as its
  // own row under each line (playback settings, on by default)
  const romanizedLyrics = useCanvasRomanizedLyrics(translatedLyrics);

  const [lyricsVisible, setLyricsVisible] = useState(readStoredLyricsVisible);
  const lyricsPulse = useRef(0);
  const toggleLyrics = useCallback(() => {
    setLyricsVisible((visible) => {
      const next = !visible;
      writeStoredLyricsVisible(next);
      if (next) lyricsPulse.current += 1;
      return next;
    });
  }, []);

  const currentTrackId = currentTrack?.id;
  const isMatchingTrack = Boolean(
    currentTrackId && currentLyricsTrackId === currentTrackId,
  );
  const hasLyrics = isMatchingTrack && braccatoLyrics.length > 0;
  const isInstrumental =
    isMatchingTrack &&
    !lyricsLoading &&
    !hasLyrics &&
    !lyricsError &&
    (instrumental || plainLyrics === "[INSTRUMENTAL]");
  const isLyricsLoading = !hasLyrics && lyricsLoading;
  // the "no lyrics found" status only belongs to a pane the user asked for:
  // with the Lyrics pill OFF the notch stays quiet (owner report — turning
  // the lyrics toggle off used to keep showing "no lyrics found")
  const isLyricsMissing =
    isMatchingTrack && !hasLyrics && !lyricsLoading && lyricsVisible;
  const hasTrackQuery = Boolean(currentTrack?.title || currentTrack?.artists);
  const showLyricsControls =
    isMatchingTrack &&
    !isLyricsLoading &&
    (hasTrackQuery || availableProviders.length > (hasLyrics ? 0 : 1));
  const showTopNotch = showLyricsControls || isLyricsLoading || isLyricsMissing;
  // the lyrics pane counts as open only while the pill is on: toggling it off
  // with lyrics present must collapse to the horizontal, centered layout
  const paneOpen = hasLyrics && lyricsVisible;
  const isCompactLayout = useSettledLyricsLayout({
    isMatchingTrack,
    lyricsLoading,
    hasLyrics: paneOpen,
  });

  return (
    <div
      data-theme="dark"
      className="dark relative h-full w-full overflow-hidden bg-black text-white"
    >
      <div className="absolute inset-0 overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{ backgroundColor: "var(--color-bg-primary)" }}
        />
        {(kawarpSrc || coverUrl) && !kawarpShown && (
          <img
            src={kawarpSrc || coverUrl}
            alt=""
            aria-hidden="true"
            draggable={false}
            className="absolute inset-0 h-full w-full object-cover pointer-events-none"
            style={{
              filter: "blur(64px) saturate(1.3)",
              transform: "scale(1.3)",
            }}
          />
        )}
        {effectsReady ? (
          <KawarpWrapper
            src={kawarpSrc}
            onLoad={onKawarpLoad}
            onError={onError}
          />
        ) : null}
      </div>

      <div className="absolute inset-0 z-[1] bg-black/40" />

      {/* Fullscreen Audio Spectrum Visualizer Backdrop (tryliner/desktop PR #343,
          restored after the 2.2.0 rebuild dropped it). barColor: website-port
          tint derived from the cover so the bars follow the artwork the way
          upstream's bright ambient wash makes them read. */}
      <div className="absolute inset-0 z-[2] pointer-events-none overflow-hidden select-none">
        <SpectrumVisualizer
          className="w-full h-full"
          barCount={32}
          barColor={coverBarColor}
        />
      </div>

      <FullscreenFrameGlass />

      <div className="absolute inset-1.5 z-10 flex [container-type:inline-size]">
        {/* left: player UI — vertical while the lyrics pane is on, horizontal
            once the pill is toggled off or the track has no lyrics; glides from
            half-width to the full row as the pane collapses */}
        <motion.div
          initial={false}
          animate={{ width: paneOpen ? "50%" : "100%" }}
          transition={LYRICS_TOGGLE_TRANSITION}
          className="flex flex-1 flex-col items-center justify-center gap-5 overflow-hidden"
        >
          <PlayerUiElements
            onClose={onClose}
            layout={isCompactLayout ? "horizontal" : "vertical"}
          />
        </motion.div>

        {/* right: lyrics pane — collapses to zero width while the left column
            expands */}
        <motion.div
          initial={false}
          animate={{
            width: paneOpen ? "50%" : "0%",
            opacity: paneOpen ? 1 : 0,
            x: paneOpen ? 0 : 48,
          }}
          transition={LYRICS_TOGGLE_TRANSITION}
          className="h-full min-h-0 flex flex-col relative overflow-hidden"
        >
          <div
            className="absolute top-0 bottom-0 right-0 flex-col pl-2 pr-6"
            style={{
              // the lyrics column keeps its settled width (half the player
              // row) while the pane slides open/closed — the canvas only
              // re-lays-out on a real size change, so a width that animates
              // every frame re-layouts the whole song on each frame and the
              // lyrics show up late. The pane clips it instead.
              width: "50cqw",
              // the canvas stays mounted across toggles — unmounting it made
              // every off→on toggle rebuild the renderer, re-layout and wait
              // for the first paint before the lyrics showed up
              display: hasLyrics ? "flex" : "none",
            }}
          >
            <AnimatePresence initial={false}>
              {hasLyrics && (
                <motion.div
                  key={`lyrics-${currentTrackId}`}
                  initial={{ opacity: 0 }}
                  animate={{
                    opacity: lyricsVisible ? 1 : 0,
                    pointerEvents: lyricsVisible ? "auto" : "none",
                  }}
                  exit={{ opacity: 0, pointerEvents: "none" }}
                  transition={{ duration: 0.22, ease: "easeInOut" }}
                  className="absolute inset-0 flex flex-col"
                >
                  <CanvasLyricsView
                    lyrics={
                      romanizedLyrics.length > 0
                        ? romanizedLyrics
                        : braccatoLyrics
                    }
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      </div>

      <div className="absolute top-1.5 left-1/2 z-30 flex -translate-x-1/2 justify-center pointer-events-none">
        <AnimatePresence>
          {showTopNotch && (
            <motion.div
              key="top-notch"
              initial={{ opacity: 0, y: -12 }}
              animate={{
                opacity: 1,
                y: 0,
                transition: { duration: 0.4, ease: [0.32, 0.72, 0, 1] },
              }}
              exit={{
                opacity: 0,
                y: -12,
                transition: { duration: 0.24, ease: [0.4, 0, 0.2, 1] },
              }}
            >
              <FullscreenTopNotch>
                {showLyricsControls && (
                  <LyricsNotchControls hasLyrics={hasLyrics} />
                )}
                {isLyricsLoading && <LyricsNotchStatus kind="loading" />}
                {isLyricsMissing && (
                  <LyricsNotchStatus
                    kind={isInstrumental ? "instrumental" : "missing"}
                  />
                )}
              </FullscreenTopNotch>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* top-right corner: the lyrics sync engine (only while unsynced) —
          the mirror of the close notch, where AI Translate used to sit */}
      <div className="absolute top-1.5 right-1.5 z-30">
        <LinerSyncPill />
      </div>

      <div className="absolute top-1.5 left-1.5 z-30">
        <Notch align="start" tone="glass" blur>
          <button
            type="button"
            aria-label={t("player.close_fullscreen")}
            onClick={onClose}
            data-no-window-drag
            className="inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-control border-none bg-transparent text-white/70 transition-colors select-none hover:bg-white/10 hover:text-white active:scale-95"
          >
            <DownLine size={16} />
          </button>
          {isMatchingTrack && (
            <button
              type="button"
              aria-label={t("player.lyrics")}
              title={t("player.lyrics")}
              onClick={toggleLyrics}
              data-no-window-drag
              className={`relative inline-flex h-[26px] cursor-pointer select-none items-center overflow-hidden rounded-control border-none px-[9px] transition-colors duration-200 ease-out active:scale-[0.9] ${
                lyricsVisible
                  ? "bg-white/15 text-white hover:bg-white/25"
                  : "bg-transparent text-white/60 hover:bg-white/10 hover:text-white"
              }`}
            >
              <motion.span
                className="relative inline-flex items-center gap-[4px] text-[12px] font-[600] leading-none tracking-wide"
                animate={{ scale: lyricsVisible ? 1 : 0.97 }}
                transition={{ type: "spring", stiffness: 350, damping: 22 }}
              >
                <AnimatePresence initial={false} mode="popLayout">
                  {lyricsVisible && (
                    <motion.span
                      key="lyrics-pill-icon"
                      initial={{ opacity: 0, width: 0, scale: 0.4 }}
                      animate={{ opacity: 1, width: 14, scale: 1 }}
                      exit={{ opacity: 0, width: 0, scale: 0.4 }}
                      transition={{
                        duration: 0.28,
                        ease: [0.32, 0.72, 0, 1],
                      }}
                      className="inline-flex items-center justify-center overflow-hidden"
                      aria-hidden
                    >
                      <Music2Fill size={12} />
                    </motion.span>
                  )}
                </AnimatePresence>
                <span className="relative">{t("player.lyrics")}</span>
              </motion.span>
            </button>
          )}
        </Notch>
      </div>
    </div>
  );
}

export default function PlayerPage() {
  const navigate = useNavigate();
  return <FullscreenPlayer onClose={() => navigate(-1)} />;
}
