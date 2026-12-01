// The boot splash runs on a fixed timeline. The three status lines take turns
// through the first 30 seconds, then the splash fades out over LEAVE_MS and
// reveals whatever is underneath: the home screen or the login screen.

export const BOOT_SPLASH_MS = 30_000;
export const BOOT_SPLASH_LEAVE_MS = 800;

export const BOOT_STEPS = [
  { fromMs: 0, key: "getting_ready" },
  { fromMs: 10_000, key: "preloading" },
  { fromMs: 20_000, key: "loading_ui" },
] as const;

export type BootStepKey = (typeof BOOT_STEPS)[number]["key"];
export type BootSplashPhase = "showing" | "leaving" | "done";

/** The status line to show after `elapsedMs` of splash. */
export function bootStepAt(elapsedMs: number): BootStepKey {
  let current: BootStepKey = BOOT_STEPS[0].key;
  for (const step of BOOT_STEPS) {
    if (elapsedMs >= step.fromMs) current = step.key;
  }
  return current;
}

export function bootSplashPhaseAt(elapsedMs: number): BootSplashPhase {
  if (elapsedMs < BOOT_SPLASH_MS) return "showing";
  if (elapsedMs < BOOT_SPLASH_MS + BOOT_SPLASH_LEAVE_MS) return "leaving";
  return "done";
}
