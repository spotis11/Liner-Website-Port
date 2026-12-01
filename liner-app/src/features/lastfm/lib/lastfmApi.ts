// Last.fm API client — direct from the browser. ws.audioscrobbler.com answers
// with access-control-allow-origin: *, so scrobbles can be signed and sent
// from the app itself: the API key / shared secret / session key live in the
// local store on this device and never touch any server.
//
// Signature rules (https://www.last.fm/api): sort every parameter
// alphabetically (api_key and method included, `format` excluded), concat
// key+value pairs, append the shared secret, md5 the whole string.

import { md5 } from "./md5";

const API_ROOT = "https://ws.audioscrobbler.com/2.0/";

export interface LastfmCredentials {
  apiKey: string;
  apiSecret: string;
  sessionKey?: string | null;
}

export interface ScrobbleTrack {
  artist: string;
  track: string;
  album?: string;
  /** track length in seconds */
  durationSec?: number;
  /** unix timestamp — the moment the track started playing */
  timestampSec?: number;
}

export class LastfmApiError extends Error {
  readonly code: number;
  constructor(code: number, message: string) {
    super(message);
    this.name = "LastfmApiError";
    this.code = code;
  }
}

export function apiSig(
  params: Record<string, string>,
  apiSecret: string,
): string {
  const ordered = Object.keys(params)
    .filter((key) => key !== "format")
    .sort()
    .map((key) => `${key}${params[key]}`)
    .join("");
  return md5(ordered + apiSecret);
}

async function lastfmCall(
  params: Record<string, string>,
  creds: LastfmCredentials,
): Promise<Record<string, unknown>> {
  const full: Record<string, string> = {
    ...params,
    method: params.method,
    api_key: creds.apiKey,
  };
  if (creds.sessionKey) full.sk = creds.sessionKey;
  full.api_sig = apiSig(full, creds.apiSecret);
  full.format = "json";

  // write calls require POST; a form-urlencoded POST is CORS-safelisted so no
  // preflight round-trip happens even against the Last.fm gateway
  const response = await fetch(API_ROOT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(full).toString(),
  });
  const data = (await response.json().catch(() => null)) as {
    error?: number;
    message?: string;
  } | null;
  if (!data) {
    throw new LastfmApiError(0, "Last.fm returned a non-JSON response");
  }
  if (data.error) {
    throw new LastfmApiError(
      data.error,
      data.message || "Last.fm request failed",
    );
  }
  return data;
}

export interface LastfmSession {
  sessionKey: string;
  username: string;
}

export async function authGetToken(
  creds: LastfmCredentials,
): Promise<string> {
  const data = await lastfmCall({ method: "auth.gettoken" }, creds);
  const token = data.token;
  if (typeof token !== "string" || !token) {
    throw new LastfmApiError(0, "auth.gettoken returned no token");
  }
  return token;
}

export async function authGetSession(
  creds: LastfmCredentials,
  token: string,
): Promise<LastfmSession> {
  const data = await lastfmCall(
    { method: "auth.getsession", token },
    creds,
  );
  const session = data.session as { key?: string; name?: string } | undefined;
  if (!session?.key) {
    throw new LastfmApiError(0, "auth.getsession returned no session key");
  }
  return { sessionKey: session.key, username: session.name ?? "Last.fm" };
}

export async function trackUpdateNowPlaying(
  creds: LastfmCredentials,
  scrobble: ScrobbleTrack,
): Promise<void> {
  await lastfmCall(
    {
      method: "track.updatenowplaying",
      artist: scrobble.artist,
      track: scrobble.track,
      ...(scrobble.album ? { album: scrobble.album } : {}),
      ...(scrobble.durationSec ? { duration: String(scrobble.durationSec) } : {}),
    },
    creds,
  );
}

export async function trackScrobble(
  creds: LastfmCredentials,
  scrobble: ScrobbleTrack,
): Promise<void> {
  await lastfmCall(
    {
      method: "track.scrobble",
      artist: scrobble.artist,
      track: scrobble.track,
      ...(scrobble.album ? { album: scrobble.album } : {}),
      ...(scrobble.durationSec ? { duration: String(scrobble.durationSec) } : {}),
      timestamp: String(
        scrobble.timestampSec ?? Math.floor(Date.now() / 1000),
      ),
    },
    creds,
  );
}

export const lastfmAuthPageUrl = (apiKey: string, callbackUrl: string) =>
  `https://www.last.fm/api/auth/?api_key=${encodeURIComponent(apiKey)}&cb=${encodeURIComponent(callbackUrl)}`;
