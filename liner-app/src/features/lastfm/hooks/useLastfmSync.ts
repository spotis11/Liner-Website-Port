import { useEffect, useRef } from "react";
import { usePlayerState } from "@/features/player/hooks/usePlayerState";
import { trackScrobble, trackUpdateNowPlaying } from "../lib/lastfmApi";
import { useLastfmStore } from "../store/lastfmStore";

// Last.fm scrobble rules: a track counts once the listener has heard at least
// half of it (or four minutes of a very long one), always at least 30 seconds,
// and tracks shorter than 30 seconds are ignored entirely. The timestamp is
// the moment playback started — that is what Last.fm puts in the listening
// history.
const MIN_TRACK_MS = 30 * 1000;
const MIN_LISTENED_MS = 30 * 1000;
const FOUR_MINUTES_MS = 4 * 60 * 1000;
// a failed scrobble retries on the next position tick, but never more often
// than this — the API answers 429s to hammering clients
const RETRY_DELAY_MS = 30 * 1000;
// repeat/replay detection: a jump back to the very start of the same track
// starts a fresh listening window instead of staying "already scrobbled"
const REPLAY_POSITION_MS = 5 * 1000;

type PlayState = {
  trackId: string | null;
  startedAtWallMs: number;
  nowPlayingSent: boolean;
  scrobbled: boolean;
  lastAttemptAt: number;
};

function resolveArtistName(track: {
  artists?: unknown;
  artist?: unknown;
  artistList?: unknown;
}): string {
  return (
    (typeof track.artists === "string" ? track.artists : "") ||
    (typeof track.artist === "string" ? track.artist : "") ||
    (Array.isArray(track.artistList) && track.artistList.length > 0
      ? track.artistList
          .map((a) => (typeof a === "string" ? a : a?.name))
          .filter(Boolean)
          .join(", ")
      : "") ||
    ""
  );
}

export function useLastfmSync() {
  const player = usePlayerState();
  const currentTrack = player.currentTrack;
  const playRef = useRef<PlayState>({
    trackId: null,
    startedAtWallMs: 0,
    nowPlayingSent: false,
    scrobbled: false,
    lastAttemptAt: 0,
  });

  useEffect(() => {
    const store = useLastfmStore.getState();
    if (!store.sessionKey) return;
    if (!store.scrobbleEnabled && !store.nowPlayingEnabled) return;

    const track = currentTrack;
    const trackId = track?.id ?? null;
    const st = playRef.current;

    if (st.trackId !== trackId) {
      st.trackId = trackId;
      st.startedAtWallMs = 0;
      st.nowPlayingSent = false;
      st.scrobbled = false;
      st.lastAttemptAt = 0;
    }
    // same track started over from the top (repeat) — arm a fresh listen
    if (
      st.scrobbled &&
      player.status === "playing" &&
      player.positionMs < REPLAY_POSITION_MS
    ) {
      st.startedAtWallMs = 0;
      st.nowPlayingSent = false;
      st.scrobbled = false;
      st.lastAttemptAt = 0;
    }

    if (!track || player.status !== "playing") return;
    if (!st.startedAtWallMs) {
      st.startedAtWallMs = Date.now() - player.positionMs;
    }

    const artist = resolveArtistName(track);
    const title = track.title;
    // scrobbles without artist+title would only come back "ignored" — skip
    if (!artist || !title) return;

    const durationMs = player.durationMs || track.durationMs || 0;
    const creds = {
      apiKey: store.apiKey,
      apiSecret: store.apiSecret,
      sessionKey: store.sessionKey,
    };
    const album =
      typeof track.album === "string" ? track.album : track.album?.title;

    if (
      store.nowPlayingEnabled &&
      !st.nowPlayingSent &&
      durationMs >= MIN_TRACK_MS
    ) {
      st.nowPlayingSent = true;
      void trackUpdateNowPlaying(creds, {
        artist,
        track: title,
        album: album || undefined,
        durationSec: Math.round(durationMs / 1000),
      }).catch(() => undefined);
    }

    const listenedEnough =
      durationMs >= MIN_TRACK_MS &&
      player.positionMs >= MIN_LISTENED_MS &&
      (player.positionMs >= durationMs / 2 ||
        player.positionMs >= FOUR_MINUTES_MS);
    const canRetry =
      Date.now() - st.lastAttemptAt >= RETRY_DELAY_MS || st.lastAttemptAt === 0;
    if (st.scrobbled || !listenedEnough || !canRetry) return;

    st.scrobbled = true;
    st.lastAttemptAt = Date.now();
    void trackScrobble(creds, {
      artist,
      track: title,
      album: album || undefined,
      durationSec: Math.round(durationMs / 1000),
      timestampSec: Math.floor(st.startedAtWallMs / 1000),
    })
      .then(() => {
        st.lastAttemptAt = 0;
      })
      .catch(() => {
        // unlock for a throttled retry rather than losing the scrobble
        st.scrobbled = false;
        st.lastAttemptAt = Date.now();
      });
  }, [
    player.status,
    player.positionMs,
    player.durationMs,
    currentTrack,
  ]);
}
