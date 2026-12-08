export {
  parseRawLyrics,
  applyLyricsOffset,
  type ParsedLyrics,
  type WordData,
} from "./engine/lyricsParser";
export {
  useLyricsStore,
  hasSyncedLyricsSources,
  type LyricsProviderOption,
} from "./store/lyricsStore";
export {
  lyricsCache,
  isLyricsCandidate,
  shouldCacheLyricsCandidate,
  isProvisionalLyricsCandidate,
  mergeLyricsProvider,
  compareLyricsCandidates,
  isBetterLyricsCandidate,
  isWordLevelSync,
  lyricsTtlMs,
  type CachedLyricsItem,
} from "./store/lyricsCache";
export {
  useLyricsAnimator,
  type LyricsWord,
  type SyncedLine,
} from "./hooks/useLyricsAnimator";
export {
  LyricsProviderIsland,
  useOffsetControlVisible,
} from "./ui/LyricsProviderIsland";
export { LyricsNotchControls } from "./ui/LyricsNotchControls";
export { LinerSyncPill } from "./ui/LyricsSyncButton";
// website port: AI translation of lyrics (our own /api/ai-translate backend)
export {
  useLyricsAiTranslation,
  useCanvasTranslatedLyrics,
  ensureTranslation,
  useAiTranslatePrefetch,
  AiTranslateButton,
  AiTranslateSettingsTab,
  type AiProviderId,
  type TranslationStatus,
} from "./aiTranslate";
// website port: Romanize — Latin-script transcription under lyrics written
// in other alphabets (Arabic, Russian, Korean, Chinese…), on by default
export {
  useRomanizeStore,
  useCanvasRomanizedLyrics,
  useRomanizePrefetch,
  romanizeCacheKey,
} from "./romanize";
export {
  LyricsCanvasRenderer,
  type LyricsClock,
  type EdgesListener,
} from "./canvas/lyricsCanvasRenderer";
