import { describe, expect, it } from "vitest";
import {
  BOOT_SPLASH_LEAVE_MS,
  BOOT_SPLASH_MS,
  bootSplashPhaseAt,
  bootStepAt,
} from "./bootSplashTimeline";

describe("bootStepAt", () => {
  it("walks the three status lines across the first 30 seconds", () => {
    expect(bootStepAt(0)).toBe("getting_ready");
    expect(bootStepAt(9_999)).toBe("getting_ready");
    expect(bootStepAt(10_000)).toBe("preloading");
    expect(bootStepAt(19_999)).toBe("preloading");
    expect(bootStepAt(20_000)).toBe("loading_ui");
    expect(bootStepAt(29_000)).toBe("loading_ui");
  });
});

describe("bootSplashPhaseAt", () => {
  it("shows for 30 seconds, fades out, then is done", () => {
    expect(BOOT_SPLASH_MS).toBe(30_000);
    expect(bootSplashPhaseAt(0)).toBe("showing");
    expect(bootSplashPhaseAt(BOOT_SPLASH_MS - 1)).toBe("showing");
    expect(bootSplashPhaseAt(BOOT_SPLASH_MS)).toBe("leaving");
    expect(bootSplashPhaseAt(BOOT_SPLASH_MS + BOOT_SPLASH_LEAVE_MS - 1)).toBe("leaving");
    expect(bootSplashPhaseAt(BOOT_SPLASH_MS + BOOT_SPLASH_LEAVE_MS)).toBe("done");
  });
});
