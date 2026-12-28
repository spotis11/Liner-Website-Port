import {
  getAuthSession,
  isWebsiteSession,
  type AuthTokens,
} from "@/shared/api";

/**
 * Who gets the Website User mark: a real Liner (upstream) account signed in
 * through the website port. Accounts minted by the port itself (Discord, guest,
 * local email) never get it, and neither does the desktop app, which reports
 * its OS as the platform instead of "web" (App.tsx).
 */
export function websiteUserBadgeRule(
  platform: string | undefined,
  session: AuthTokens | null,
): boolean {
  return platform === "web" && session !== null && !isWebsiteSession(session);
}

/** the mark for the account signed in on this page */
export function showsWebsiteUserBadge(): boolean {
  const platform =
    typeof window === "undefined" ? undefined : window.linerElectron?.platform;
  // the desktop app never reads its session for this: only the port does
  if (platform !== "web") return false;
  return websiteUserBadgeRule(platform, getAuthSession());
}
