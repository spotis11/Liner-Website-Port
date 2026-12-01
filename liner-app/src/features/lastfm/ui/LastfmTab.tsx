import { useState } from "react";
import { Music2Fill } from "@mingcute/react";
import { useTranslation } from "@/languages";
import { Button, TextInput, ToggleSwitch } from "@/shared/ui";
import { SettingRow, SettingSection } from "../../settings/ui/controls";
import {
  lastfmAuthPageUrl,
} from "../lib/lastfmApi";
import { useLastfmStore } from "../store/lastfmStore";

export function LastfmTab({ searchQuery }: { searchQuery?: string }) {
  const { t } = useTranslation();

  const apiKey = useLastfmStore((s) => s.apiKey);
  const apiSecret = useLastfmStore((s) => s.apiSecret);
  const sessionKey = useLastfmStore((s) => s.sessionKey);
  const username = useLastfmStore((s) => s.username);
  const sessionError = useLastfmStore((s) => s.sessionError);
  const scrobbleEnabled = useLastfmStore((s) => s.scrobbleEnabled);
  const nowPlayingEnabled = useLastfmStore((s) => s.nowPlayingEnabled);
  const setCredentials = useLastfmStore((s) => s.setCredentials);
  const setSession = useLastfmStore((s) => s.setSession);
  const setSessionError = useLastfmStore((s) => s.setSessionError);
  const disconnect = useLastfmStore((s) => s.disconnect);
  const setScrobbleEnabled = useLastfmStore((s) => s.setScrobbleEnabled);
  const setNowPlayingEnabled = useLastfmStore((s) => s.setNowPlayingEnabled);

  const [draftKey, setDraftKey] = useState(apiKey);
  const [draftSecret, setDraftSecret] = useState(apiSecret);
  const [localError, setLocalError] = useState("");
  const [connecting, setConnecting] = useState(false);

  const connected = Boolean(sessionKey);

  const handleConnect = () => {
    const key = draftKey.trim();
    const secret = draftSecret.trim();
    if (!key || !secret) {
      setLocalError(
        t("settings.lastfm.error_credentials") ||
          "Enter both an API key and a shared secret before connecting.",
      );
      return;
    }
    setLocalError("");
    setSessionError(null);
    setCredentials(key, secret);
    setConnecting(true);
    // the auth page opens in a new tab and sends the user back with
    // ?lastfm_auth=1&token=… — the app-level callback hook exchanges the
    // token for a session the moment they return
    const callbackUrl = `${window.location.origin}${window.location.pathname}?lastfm_auth=1`;
    window.open(
      lastfmAuthPageUrl(key, callbackUrl),
      "_blank",
      "noopener,noreferrer",
    );
  };

  const handleDisconnect = () => {
    disconnect();
    setSessionError(null);
    setLocalError("");
  };

  const statusLine = connected
    ? t("settings.lastfm.connected_as", { username: username ?? "Last.fm" }) ||
      `Connected as ${username ?? "Last.fm"} — scrobbling from this device only.`
    : t("settings.lastfm.not_connected") ||
      "Not connected. Credentials and the session are stored on this device only.";

  return (
    <div className="flex flex-col gap-[28px]">
      <SettingSection
        label={t("settings.lastfm.section_connect") || "Connect Last.fm"}
      >
        <div className="flex flex-col gap-[12px] rounded-[14px] bg-bg-surface/70 p-[14px] dark:bg-white/[0.06]">
          <p className="m-0 text-[13px] leading-[1.5] text-text-secondary">
            {t("settings.lastfm.step_create") ||
              "Create a free API account at last.fm/api/account/create, then paste the API key and shared secret here. Everything is stored on this device and signs scrobbles locally."}{" "}
            <button
              type="button"
              onClick={() =>
                window.open(
                  "https://www.last.fm/api/account/create",
                  "_blank",
                  "noopener,noreferrer",
                )
              }
              className="cursor-pointer border-0 bg-transparent p-0 text-[13px] text-[color:var(--accent,#3b82f6)] underline hover:opacity-80"
            >
              {t("settings.lastfm.create_account") || "Create an API account"}
            </button>
          </p>

          <div className="flex items-center gap-[10px]">
            <Music2Fill size={16} className="shrink-0 text-text-secondary" />
            <TextInput
              size="sm"
              autoComplete="off"
              name="lastfm-api-key"
              spellCheck={false}
              placeholder={
                t("settings.lastfm.api_key_placeholder") ||
                "Paste your Last.fm API key"
              }
              value={draftKey}
              onChange={(event) => setDraftKey(event.target.value)}
              className="flex-1"
              aria-label={
                t("settings.lastfm.api_key_placeholder") || "Last.fm API key"
              }
            />
          </div>
          <div className="flex items-center gap-[10px]">
            <TextInput
              size="sm"
              type="password"
              autoComplete="new-password"
              name="lastfm-api-secret"
              spellCheck={false}
              placeholder={
                t("settings.lastfm.api_secret_placeholder") ||
                "Paste the shared secret"
              }
              value={draftSecret}
              onChange={(event) => setDraftSecret(event.target.value)}
              className="flex-1"
              aria-label={
                t("settings.lastfm.api_secret_placeholder") ||
                "Last.fm shared secret"
              }
            />
            {connected ? (
              <Button variant="secondary" size="sm" onClick={handleDisconnect}>
                {t("settings.lastfm.disconnect") || "Disconnect"}
              </Button>
            ) : (
              <Button
                variant="primary"
                size="sm"
                onClick={handleConnect}
                disabled={!draftKey.trim() || !draftSecret.trim()}
              >
                {connecting && !connected
                  ? t("settings.lastfm.auth_pending") || "Waiting for Last.fm…"
                  : t("settings.lastfm.connect") || "Connect"}
              </Button>
            )}
          </div>

          <p className="m-0 text-[12.5px] leading-[1.45] text-text-secondary">
            {statusLine}
          </p>
          {(localError || sessionError) && (
            <p className="m-0 text-[12.5px] leading-[1.45] text-red-500">
              {localError || sessionError}
            </p>
          )}
        </div>
      </SettingSection>

      <SettingSection
        label={t("settings.lastfm.section_scrobbling") || "Scrobbling"}
      >
        <SettingRow
          title={t("settings.lastfm.enable.title") || "Scrobble tracks"}
          description={
            t("settings.lastfm.enable.description") ||
            "Send played tracks to your Last.fm library once they pass the halfway point."
          }
          explained
          titleKey="settings.lastfm.enable.title"
          descKey="settings.lastfm.enable.description"
          searchQuery={searchQuery}
          control={
            <ToggleSwitch
              checked={scrobbleEnabled}
              onChange={setScrobbleEnabled}
              aria-label={
                t("settings.lastfm.enable.title") || "Scrobble tracks"
              }
            />
          }
        />
        <SettingRow
          title={
            t("settings.lastfm.now_playing.title") || "Update now playing"
          }
          description={
            t("settings.lastfm.now_playing.description") ||
            "Show the current track in your Last.fm profile while it plays."
          }
          explained
          titleKey="settings.lastfm.now_playing.title"
          descKey="settings.lastfm.now_playing.description"
          searchQuery={searchQuery}
          control={
            <ToggleSwitch
              checked={nowPlayingEnabled}
              onChange={setNowPlayingEnabled}
              aria-label={
                t("settings.lastfm.now_playing.title") ||
                "Update now playing"
              }
            />
          }
        />
      </SettingSection>
    </div>
  );
}
