import { describe, expect, it } from "vitest";
import type { AuthTokens } from "@/shared/api";
import { websiteUserBadgeRule } from "./websiteUserBadge";

function session(accessToken: string, refreshToken: string): AuthTokens {
  return {
    accessToken,
    refreshToken,
    accessTokenExpiresAt: "",
    user: {} as AuthTokens["user"],
  };
}

const upstream = session("eyJhbGciOiJIUzI1NiJ9.upstream", "upstream-refresh");
const portAccessToken = session("at_port", "upstream-refresh");
const portRefreshToken = session("upstream-access", "rt_port");

describe("websiteUserBadgeRule", () => {
  it("shows the mark for an upstream Liner account on the website port", () => {
    expect(websiteUserBadgeRule("web", upstream)).toBe(true);
  });

  it("never shows it for accounts minted by the port itself", () => {
    expect(websiteUserBadgeRule("web", portAccessToken)).toBe(false);
    expect(websiteUserBadgeRule("web", portRefreshToken)).toBe(false);
  });

  it("never shows it on the desktop app", () => {
    expect(websiteUserBadgeRule("linux", upstream)).toBe(false);
    expect(websiteUserBadgeRule("win32", upstream)).toBe(false);
    expect(websiteUserBadgeRule(undefined, upstream)).toBe(false);
  });

  it("never shows it while signed out", () => {
    expect(websiteUserBadgeRule("web", null)).toBe(false);
  });
});
