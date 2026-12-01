import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { debouncedStorage } from "@/shared/utils/storage";

// Last.fm credentials + session live in localStorage on this device only —
// same model as the web Discord RPC token. The session error is transient
// (auth callback / tab feedback) and is deliberately not persisted.
interface LastfmState {
  apiKey: string;
  apiSecret: string;
  sessionKey: string | null;
  username: string | null;
  scrobbleEnabled: boolean;
  nowPlayingEnabled: boolean;
  sessionError: string | null;
  setCredentials: (apiKey: string, apiSecret: string) => void;
  setSession: (sessionKey: string, username: string) => void;
  setSessionError: (message: string | null) => void;
  disconnect: () => void;
  setScrobbleEnabled: (enabled: boolean) => void;
  setNowPlayingEnabled: (enabled: boolean) => void;
  hasCredentials: () => boolean;
  isConnected: () => boolean;
}

export const useLastfmStore = create<LastfmState>()(
  persist(
    (set, get) => ({
      apiKey: "",
      apiSecret: "",
      sessionKey: null,
      username: null,
      scrobbleEnabled: true,
      nowPlayingEnabled: true,
      sessionError: null,
      setCredentials: (apiKey, apiSecret) =>
        set({ apiKey: apiKey.trim(), apiSecret: apiSecret.trim() }),
      setSession: (sessionKey, username) =>
        set({ sessionKey, username, sessionError: null }),
      setSessionError: (message) => set({ sessionError: message }),
      disconnect: () =>
        set({ sessionKey: null, username: null, sessionError: null }),
      setScrobbleEnabled: (enabled) => set({ scrobbleEnabled: enabled }),
      setNowPlayingEnabled: (enabled) => set({ nowPlayingEnabled: enabled }),
      hasCredentials: () =>
        Boolean(get().apiKey.trim() && get().apiSecret.trim()),
      isConnected: () => Boolean(get().sessionKey),
    }),
    {
      name: "liner-lastfm",
      storage: createJSONStorage(() => debouncedStorage),
      partialize: (state) => ({
        apiKey: state.apiKey,
        apiSecret: state.apiSecret,
        sessionKey: state.sessionKey,
        username: state.username,
        scrobbleEnabled: state.scrobbleEnabled,
        nowPlayingEnabled: state.nowPlayingEnabled,
      }),
    },
  ),
);
