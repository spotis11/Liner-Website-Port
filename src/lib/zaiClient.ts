// One SDK client for the process, shared by the Liner AI routes (translate and
// word alignment). ZAI.create() pays connection/setup cost on every call;
// keeping the instance around turns repeat requests into a single model
// round-trip instead of setup + round-trip. Warmed at module load so the FIRST
// user request doesn't pay setup + round-trip either.
//
// Config resolution: the SDK scans process.cwd() → $HOME → /etc for
// .z-ai-config and nothing else. The deploy ships the config into the
// standalone ROOT (next to server.js), but the runtime's cwd is whatever
// running.sh starts the process from — when that differs from the standalone
// root the SDK finds nothing and every AI route 502s instantly (the align
// route has no relay/MyMemory fallback to mask it, unlike translate). So
// before the first create(), if cwd has no config, copy it in from the
// server directory (dirname of the running script) or /etc. The file carries
// credentials: it is never logged, only copied where the SDK already looks.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import ZAI from "z-ai-web-dev-sdk";

const CONFIG_NAME = ".z-ai-config";

export type ZaiConfigOrigin = "cwd" | "server-dir" | "etc" | "none";

let configOrigin: ZaiConfigOrigin | null = null;

/** Where the SDK's config came from — for diagnostics only, never the contents. */
export function getZaiConfigOrigin(): ZaiConfigOrigin | null {
  return configOrigin;
}

function looksValid(file: string): boolean {
  try {
    const raw = fs.readFileSync(file, "utf-8");
    const parsed = JSON.parse(raw) as { baseUrl?: string; apiKey?: string };
    return Boolean(parsed.baseUrl && parsed.apiKey);
  } catch {
    return false;
  }
}

/**
 * Make sure the SDK's cwd scan will find .z-ai-config. Returns where the
 * config ultimately came from. "none" means no valid config anywhere —
 * ZAI.create() will throw and callers answer 502.
 */
export function ensureZaiConfig(): ZaiConfigOrigin {
  if (configOrigin) return configOrigin;

  const cwdConfig = path.join(process.cwd(), CONFIG_NAME);
  if (looksValid(cwdConfig)) {
    configOrigin = "cwd";
    return configOrigin;
  }
  // dirname(process.argv[1]) is the standalone root no matter which directory
  // the process was started from (Next standalone: the server.js location).
  const candidates: Array<{ origin: ZaiConfigOrigin; file: string }> = [
    { origin: "server-dir", file: path.join(path.dirname(process.argv[1] ?? ""), CONFIG_NAME) },
    { origin: "etc", file: path.join("/etc", CONFIG_NAME) },
  ];
  // The copy lands in one of the directories the SDK itself scans: the cwd
  // first, the home directory when the cwd is read-only.
  const targets = [process.cwd(), os.homedir()];
  for (const { origin, file } of candidates) {
    try {
      if (!looksValid(file)) continue;
      for (const target of targets) {
        try {
          const destination = path.join(target, CONFIG_NAME);
          if (looksValid(destination)) {
            configOrigin = origin;
            return configOrigin;
          }
          fs.copyFileSync(file, destination);
          fs.chmodSync(destination, 0o644);
          configOrigin = origin;
          return configOrigin;
        } catch {
          /* unwritable target — try the next one */
        }
      }
    } catch {
      /* unreadable candidate — try the next one */
    }
  }

  configOrigin = "none";
  return configOrigin;
}

let zaiClient: Awaited<ReturnType<typeof ZAI.create>> | null = null;

export async function getZai() {
  ensureZaiConfig();
  if (!zaiClient) zaiClient = await ZAI.create();
  return zaiClient;
}

getZai().catch(() => {
  /* warmup is best-effort; the request path retries */
});
