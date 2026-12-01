// ensureZaiConfig has to find the SDK config even when the server's cwd is
// not the standalone root (running.sh starts server.js from wherever it
// likes; the deploy ships .z-ai-config next to server.js). Each scenario
// needs a fresh module instance, so the module under test is re-imported
// with vi.resetModules() per case.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const VALID_CONFIG = JSON.stringify({
  baseUrl: "https://internal-api.z.ai/v1",
  apiKey: "test-key",
  chatId: "",
  userId: "",
  token: "",
});

let roots: { cwd: string; serverDir: string; home: string };
const realArgv1 = process.argv[1];
const realCwd = process.cwd();

beforeEach(() => {
  roots = {
    cwd: fs.mkdtempSync(path.join(os.tmpdir(), "zai-cwd-")),
    serverDir: fs.mkdtempSync(path.join(os.tmpdir(), "zai-srv-")),
    home: fs.mkdtempSync(path.join(os.tmpdir(), "zai-home-")),
  };
  vi.resetModules();
});

afterEach(() => {
  fs.rmSync(roots.cwd, { recursive: true, force: true });
  fs.rmSync(roots.serverDir, { recursive: true, force: true });
  fs.rmSync(roots.home, { recursive: true, force: true });
});

afterAll(() => {
  process.argv[1] = realArgv1;
  process.chdir(realCwd);
});

async function loadModule() {
  return import("./zaiClient");
}

// This sandbox carries a valid /etc/.z-ai-config (the SDK's last resort).
// Scenarios that assert "no config anywhere" block it for the duration.
function hideEtc() {
  const realRead = fs.readFileSync.bind(fs);
  const readSpy = vi
    .spyOn(fs, "readFileSync")
    .mockImplementation(((file: fs.PathLike, options?: unknown) => {
      if (String(file).startsWith("/etc/")) {
        throw new Error("no /etc in this scenario");
      }
      return realRead(file, options as fs.WriteFileOptions);
    }) as typeof fs.readFileSync);
  return () => readSpy.mockRestore();
}

describe("ensureZaiConfig", () => {
  it("copies the config from the server directory when cwd has none", async () => {
    fs.writeFileSync(path.join(roots.serverDir, ".z-ai-config"), VALID_CONFIG);
    process.argv[1] = path.join(roots.serverDir, "server.js");
    process.chdir(roots.cwd);
    // /etc and $HOME must not be consulted first: point HOME elsewhere (the
    // SDK's own scan is not under test here, only the copy decision).
    const originalHome = process.env.HOME;
    process.env.HOME = roots.home;
    try {
      const { ensureZaiConfig } = await loadModule();
      expect(ensureZaiConfig()).toBe("server-dir");
      expect(fs.readFileSync(path.join(roots.cwd, ".z-ai-config"), "utf-8")).toBe(
        VALID_CONFIG,
      );
    } finally {
      process.env.HOME = originalHome;
    }
  });

  it("keeps an already-valid cwd config untouched", async () => {
    fs.writeFileSync(path.join(roots.cwd, ".z-ai-config"), VALID_CONFIG);
    process.argv[1] = path.join(roots.serverDir, "server.js");
    process.chdir(roots.cwd);
    const { ensureZaiConfig } = await loadModule();
    expect(ensureZaiConfig()).toBe("cwd");
    // no stray copy from the (empty) server dir
    expect(fs.existsSync(path.join(roots.serverDir, ".z-ai-config"))).toBe(false);
  });

  it("reports none when no candidate carries a valid config", async () => {
    const restoreEtc = hideEtc();
    process.argv[1] = path.join(roots.serverDir, "server.js");
    process.chdir(roots.cwd);
    const originalHome = process.env.HOME;
    process.env.HOME = roots.home;
    try {
      const { ensureZaiConfig } = await loadModule();
      expect(ensureZaiConfig()).toBe("none");
    } finally {
      process.env.HOME = originalHome;
      restoreEtc();
    }
  });

  it("rejects a config without baseUrl/apiKey instead of copying it", async () => {
    const restoreEtc = hideEtc();
    fs.writeFileSync(
      path.join(roots.serverDir, ".z-ai-config"),
      JSON.stringify({ baseUrl: "https://x" }), // no apiKey
    );
    process.argv[1] = path.join(roots.serverDir, "server.js");
    process.chdir(roots.cwd);
    const originalHome = process.env.HOME;
    process.env.HOME = roots.home;
    try {
      const { ensureZaiConfig } = await loadModule();
      expect(ensureZaiConfig()).toBe("none");
      expect(fs.existsSync(path.join(roots.cwd, ".z-ai-config"))).toBe(false);
    } finally {
      process.env.HOME = originalHome;
      restoreEtc();
    }
  });
});
