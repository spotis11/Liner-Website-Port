import { useEffect } from "react";
import { authGetSession } from "../lib/lastfmApi";
import { useLastfmStore } from "../store/lastfmStore";

// The Last.fm auth page sends the user back to the site with ?token=… next to
// our lastfm_auth marker. This runs once per app load: strip the query (so a
// refresh or a shared link can't replay the one-time token), then exchange it
// for a session key with the credentials already stored on this device.
export function useLastfmAuthCallback() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const token = url.searchParams.get("token");
    if (!url.searchParams.has("lastfm_auth") || !token) return;

    url.searchParams.delete("token");
    url.searchParams.delete("lastfm_auth");
    window.history.replaceState(
      {},
      "",
      url.pathname + url.search + window.location.hash,
    );

    const store = useLastfmStore.getState();
    if (!store.hasCredentials()) {
      store.setSessionError(
        "Last.fm sent back a token but no API key / shared secret is saved on this device — paste them in Settings → Last.fm and connect again.",
      );
      return;
    }
    authGetSession(
      { apiKey: store.apiKey, apiSecret: store.apiSecret },
      token,
    )
      .then((session) =>
        store.setSession(session.sessionKey, session.username),
      )
      .catch((error: unknown) => {
        store.setSessionError(
          error instanceof Error
            ? error.message
            : "Last.fm session exchange failed",
        );
      });
  }, []);
}
