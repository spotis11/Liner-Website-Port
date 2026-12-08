import { HashRouter } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import {
  ToastProvider,
  AppleEmojiProvider,
  RootErrorBoundary,
  GlobalTooltip,
  WindowAnimationContainer,
} from "@/shared/ui";
import { useWindowDrag } from "@/shared/hooks";
import { useEffect } from "react";
import { useAppIconSync, useHiddenStore } from "@/features/player";
import { I18nProvider } from "@/languages";
import { AuthLock, useAuthStore } from "@/features/auth";
import { CoverSwRegistrar } from "@/features/covers";
import { useRealtimeSync } from "@/shared/realtime";
import { NotificationToastBridge } from "@/features/notifications";
import { useTouchBarSync } from "@/features/touchbar";
import { useOverlaySync } from "@/features/overlay";
import { useDiscordLinkWarmup, useDiscordSync } from "@/features/discord";
import {
  useLastfmAuthCallback,
  useLastfmSync,
} from "@/features/lastfm";
import {
  useAiTranslatePrefetch,
  useRomanizePrefetch,
} from "@/features/lyrics";
import { installAiTranslateFanBridge } from "@/features/lyrics/aiTranslate/fanBridge";
import { AppRoutes } from "./routes";
import DeeplinkHandler from "./DeeplinkHandler";
import EnvironmentWarning from "./EnvironmentWarning";
import { ConnectionIssueModal } from "@/features/connectivity";
import { HumanCheckNotice } from "@/features/human-check";
import { OtpVerifyGate } from "@/features/auth/otp";
import { useThemeCustomizationSync } from "@/features/settings";
import { LikeBurstOverlay } from "@/features/player/ui/LikeBurst";
import "./globals.css";

function AppIconSync() {
  useAppIconSync();
  return null;
}

function HiddenSync() {
  const userId = useAuthStore((state) =>
    state.status === "authenticated" ? (state.user?.id ?? null) : null,
  );
  useEffect(() => {
    void useHiddenStore
      .getState()
      .sync(userId)
      .catch(() => undefined);
  }, [userId]);
  return null;
}

function RealtimeSync() {
  // website port: /v1/realtime/ws is a desktop relay surface — the web has
  // no WS server, so skip the sync instead of hammering a 503 handshake
  // forever. NOTE: the shim also defines window.linerElectron (platform
  // "web"), so the check must look at the platform, not just the bridge's
  // existence — the old `!window.linerElectron` gate never fired on the web
  // and the socket retried all session long.
  const platform =
    typeof window !== "undefined"
      ? ((window as unknown as { linerElectron?: { platform?: string } })
          .linerElectron?.platform ?? undefined)
      : undefined;
  if (platform === "web") return null;
  useRealtimeSync();
  return null;
}

function AiTranslateFanBridge() {
  // the fullscreen player's fan-layer pill toggles the app's own AI
  // translate store — see features/lyrics/aiTranslate/fanBridge.ts
  useEffect(() => installAiTranslateFanBridge(), []);
  return null;
}

function ThemeSync() {
  useThemeCustomizationSync();
  return null;
}

function TouchBarSync() {
  useTouchBarSync();
  return null;
}

function OverlaySync() {
  useOverlaySync();
  return null;
}

function DiscordSync() {
  useDiscordSync();
  useDiscordLinkWarmup();
  return null;
}

function LastfmSync() {
  // consumes ?lastfm_auth=1&token=… once per load, then keeps scrobbles and
  // now-playing updates flowing for as long as the app is open
  useLastfmAuthCallback();
  useLastfmSync();
  return null;
}

// website port: starts AI-translation requests the moment lyrics arrive
function AiTranslatePrefetch() {
  useAiTranslatePrefetch();
  // Romanize prefetch (Latin transcription of non-Latin lyrics) — same
  // fire-on-lyrics-arrival contract as the translation prefetch above
  useRomanizePrefetch();
  return null;
}

export default function App() {
  useWindowDrag();

  return (
    <HashRouter>
      <CoverSwRegistrar />
      <ThemeProvider
        attribute="data-theme"
        defaultTheme="system"
        enableSystem={true}
        disableTransitionOnChange
      >
        <GlobalTooltip />
        <ThemeSync />
        <AppIconSync />
        <HiddenSync />
        <TouchBarSync />
        <OverlaySync />
        <DiscordSync />
        <LastfmSync />
        <AiTranslatePrefetch />
        <AiTranslateFanBridge />
        <AppleEmojiProvider>
          <I18nProvider>
            <ToastProvider>
              <RealtimeSync />
              <NotificationToastBridge />
              <RootErrorBoundary>
                <WindowAnimationContainer>
                  {/* Mochy like burst: one full-screen canvas for the whole
                      app, so hearts fly from any like button while it is on
                      screen */}
                  <LikeBurstOverlay />
                  <DeeplinkHandler />
                  <EnvironmentWarning />
                  <ConnectionIssueModal />
                  <HumanCheckNotice />
                  <OtpVerifyGate />
                  <AuthLock>
                    <AppRoutes />
                  </AuthLock>
                </WindowAnimationContainer>
              </RootErrorBoundary>
            </ToastProvider>
          </I18nProvider>
        </AppleEmojiProvider>
      </ThemeProvider>
    </HashRouter>
  );
}
