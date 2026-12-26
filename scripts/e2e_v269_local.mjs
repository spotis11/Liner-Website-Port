// Local e2e verification of the v2.6.9 web shell, run against the standalone
// Next.js server on 127.0.0.1:3111 (the SAME build that gets deployed):
//
//   DISCORD
//     1. with a stored token, the app's own web-RPC engine connects through a
//        MOCK Discord gateway (fake WebSocket) — READY carries username+avatar
//     2. the "Discord app" row shows the avatar + "… as MockUser" instead of
//        "waiting for the Discord app"
//     3. the "Connect with Discord" card shows the avatar next to the name
//     4. the Unofficial-method warning carries NO GitHub repo link
//     5. presence payload: default Status line = artist → activity name is the
//        artist; switching the dropdown to "Liner" re-sends the presence with
//        name "Liner Website Port By JayJoice" and status_display_type 0
//        (the owner's bug: the dropdown used to never reach the engine)
//   AI TRANSLATE
//     6. a "Custom (OpenAI)" tile exists; selecting it reveals the token,
//        model and Base URL fields; filling them against a MOCK
//        OpenAI-compatible server and pressing Test succeeds end-to-end
import { chromium } from "playwright";
import { spawn } from "node:child_process";

const BASE = "http://127.0.0.1:3111";
const failures = [];
const ok = (name) => console.log("PASS:", name);
const bad = (name, detail) => {
  failures.push(name);
  console.log("FAIL:", name, "—", detail);
};

// ---------------------------------------------------------------- servers --
const mock = spawn("node", ["scripts/mock_openai_server.mjs"], {
  stdio: ["ignore", "pipe", "pipe"],
});
mock.on("error", (e) => console.log("[mock-ai] spawn error:", e.message));
mock.stdout.on("data", (d) => process.stdout.write("[mock-ai] " + d));
mock.stderr.on("data", (d) => process.stderr.write("[mock-ai!] " + d));

const app = spawn("node", ["server.js"], {
  cwd: ".next/standalone",
  env: { ...process.env, PORT: "3111", HOSTNAME: "127.0.0.1" },
  stdio: ["ignore", "pipe", "pipe"],
});
app.stdout.on("data", () => {});
app.stderr.on("data", (d) => process.stderr.write("[app] " + d));

async function waitHttp(url, tries = 60) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok || r.status === 404) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

const appUp = await waitHttp(BASE + "/liner/index.html");
const mockUp = await waitHttp("http://127.0.0.1:9911/__stats");
if (!appUp || !mockUp) {
  console.log("FATAL: appUp=", appUp, "mockUp=", mockUp);
  mock.kill();
  app.kill();
  process.exit(1);
}
console.log("app up, mock up");

// ---------------------------------------------------------------- browser --
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

const consoleErrors = [];
page.on("console", (m) => {
  if (m.type() === "error") consoleErrors.push(m.text());
});
page.on("pageerror", (e) => consoleErrors.push("pageerror: " + e.message));
// a 401 from /api/discord/users/@me is EXPECTED here: the engine probes the
// real Discord REST with the mock token to learn the auth scheme; the mock
// gateway still accepts the IDENTIFY. Filter it out of the error budget.
const expected401 = [];
page.on("response", (r) => {
  if (r.status() === 401 && r.url().includes("/api/discord/")) expected401.push(r.url());
});

// tiny 1x1 png for the mocked Discord avatar CDN
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);
await page.route("**/cdn.discordapp.com/avatars/**", (route) =>
  route.fulfill({ status: 200, contentType: "image/png", body: PNG }),
);

// the fake Discord gateway: intercepts wss://gateway.discord.gg only
await page.addInitScript(() => {
  class FakeDiscordWS {
    constructor(url) {
      this.url = String(url);
      this.readyState = 0;
      this.onopen = null;
      this.onclose = null;
      this.onerror = null;
      this.onmessage = null;
      window.__gatewayFrames = window.__gatewayFrames || [];
      window.__presenceFrames = window.__presenceFrames || [];
      if (/gateway\.discord\.gg/.test(this.url)) {
        FakeDiscordWS.instances.push(this);
        setTimeout(() => {
          this.readyState = 1;
          this.onopen && this.onopen();
          this.raw({ op: 10, t: null, s: null, d: { heartbeat_interval: 41250 } });
        }, 40);
      } else {
        setTimeout(() => {
          this.readyState = 3;
          this.onerror && this.onerror(new Event("error"));
          this.onclose && this.onclose(new Event("close"));
        }, 30);
      }
    }
    raw(obj) {
      this.onmessage && this.onmessage({ data: JSON.stringify(obj) });
    }
    send(data) {
      let f;
      try {
        f = JSON.parse(data);
      } catch {
        return;
      }
      window.__gatewayFrames.push(f);
      if (f.op === 2) {
        this.raw({
          t: "READY",
          s: 1,
          op: 0,
          d: {
            user: {
              id: "864002135",
              username: "MockUser",
              discriminator: "0",
              avatar: "mockavatarhash",
            },
            session_id: "mock-session",
          },
        });
      } else if (f.op === 1) {
        this.raw({ t: null, s: 2, op: 11, d: null });
      } else if (f.op === 3) {
        window.__presenceFrames.push(f.d);
      }
    }
    close() {
      this.readyState = 3;
    }
    addEventListener(type, fn) {
      if (type === "message") this.onmessage = fn;
      else if (type === "open") this.onopen = fn;
      else if (type === "close") this.onclose = fn;
      else if (type === "error") this.onerror = fn;
    }
    removeEventListener() {}
  }
  FakeDiscordWS.instances = [];
  FakeDiscordWS.OPEN = 1;
  FakeDiscordWS.CONNECTING = 0;
  FakeDiscordWS.CLOSING = 2;
  FakeDiscordWS.CLOSED = 3;
  window.WebSocket = FakeDiscordWS;
  // the stored token makes the engine auto-connect at boot
  localStorage.setItem("liner_discord_rpc_token", "mock-user-token-abc");
});

await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(8000);
await page.screenshot({ path: "/tmp/v269-01-boot.png", fullPage: false });

// sign in as a guest through the real /api/auth/guest flow, then open Settings
// from the left rail's gear icon (the shell serves every document at /; the
// modal opens from the app, not from a /settings hard-load)
const guest = page.getByText("Continue as guest", { exact: false }).first();
if ((await guest.count()) > 0) {
  await guest.click();
  await page.waitForTimeout(7000);
}
const gear = await page.evaluate(() => {
  const els = Array.from(document.querySelectorAll("button, a, [role=button]"));
  for (const b of els) {
    const r = b.getBoundingClientRect();
    if (r.left >= 10 && r.right <= 60 && r.top > 220 && r.top < 300 && r.width > 0 && r.height > 0) {
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, tag: b.tagName };
    }
  }
  return null;
});
console.log("settings gear at:", JSON.stringify(gear));
if (gear) {
  await page.mouse.click(gear.x, gear.y);
  await page.waitForTimeout(1500);
}
await page.screenshot({ path: "/tmp/v269-01b-settings.png", fullPage: false });

// ------------------------------------------------------------- discord ----
const rpc = await page.evaluate(() => ({
  gatewayFrames: (window.__gatewayFrames || []).length,
  presenceFrames: (window.__presenceFrames || []).length,
  engineExposed: !!window.__linerDiscordRpc,
  engineStatus: window.__linerDiscordRpc?.getStatus?.() ?? null,
}));
console.log("rpc state:", JSON.stringify(rpc));
if (rpc.engineStatus?.connected && rpc.engineStatus?.username === "MockUser") {
  ok("engine connected to the mock gateway as MockUser (READY → username+avatar)");
} else {
  bad("engine gateway connect", JSON.stringify(rpc.engineStatus));
}

// open the Discord RPC tab
await page.getByText("Discord RPC", { exact: false }).first().click();
await page.waitForTimeout(1200);
await page.screenshot({ path: "/tmp/v269-02-discord.png" });

const tabText = (await page.locator("body").innerText()) || "";
if (/Rich Presence is on as MockUser|MockUser/i.test(tabText)) {
  ok("settings shows the connected user (no more waiting-for-app)");
} else {
  bad("connected user in settings", tabText.slice(0, 300));
}
if (/waiting for the Discord app/i.test(tabText)) {
  bad("waiting-for-app gone", "the old waiting text is still rendered");
} else {
  ok("waiting-for-app text is gone");
}

const avatarCount = await page.evaluate(
  () => document.querySelectorAll('img[src*="cdn.discordapp.com/avatars/864002135"]').length,
);
if (avatarCount >= 2) {
  ok(`avatar rendered ${avatarCount}x (status row + connect card)`);
} else {
  bad("avatar rendered", `only ${avatarCount} avatar img(s)`);
}

// the unofficial-method warning must carry no repo link
const warningState = await page.evaluate(() => {
  const p = Array.from(document.querySelectorAll("p")).find(
    (el) => /Unofficial method/.test(el.textContent || "") && /self-bot/.test(el.textContent || ""),
  );
  if (!p) return { found: false };
  return {
    found: true,
    links: p.querySelectorAll("a").length,
    text: (p.textContent || "").slice(0, 120),
  };
});
if (warningState.found && warningState.links === 0) {
  ok("unofficial warning has NO GitHub repo link");
} else {
  bad("unofficial warning link", JSON.stringify(warningState));
}

// presence: default statusDisplayType is "artist" — push a fake playing state
await page.evaluate(() => {
  window.__presenceFrames = [];
  window.__linerDiscordRpc.pushState({
    status: "playing",
    track: { id: "t1", title: "Test Song", artist: "Test Artist", durationMs: 180000 },
    positionMs: 1000,
    durationMs: 180000,
  });
});
await page.waitForTimeout(1800);
const bootPresence = await page.evaluate(
  () => (window.__presenceFrames || []).at(-1)?.activities?.[0] ?? null,
);
console.log("boot presence:", JSON.stringify(bootPresence));
if (bootPresence?.name === "Test Artist" && bootPresence?.status_display_type === 1) {
  ok("default Status line (artist) → presence name is the artist");
} else {
  bad("default presence", JSON.stringify(bootPresence));
}

// switch the Status line dropdown to "Liner"
const trigger = page.locator('[aria-label="Status line"]');
let triggerVisible = await trigger.count();
if (triggerVisible === 0) {
  // localized label — fall back to the first combobox-ish button in the panel
  triggerVisible = await page.locator("button[role=combobox]").count();
  if (triggerVisible > 0) await page.locator("button[role=combobox]").first().click();
} else {
  await trigger.first().click();
}
await page.waitForTimeout(800);
await page.screenshot({ path: "/tmp/v269-03-dropdown.png" });

// pick the "Liner" option (role=option or a clickable list item)
const picked = await page.evaluate(() => {
  const cands = Array.from(document.querySelectorAll('[role="option"], [cmdk-item], li, button'));
  const el = cands.find((c) => (c.textContent || "").trim() === "Liner");
  if (el) {
    el.click();
    return true;
  }
  return false;
});
console.log("picked Liner option:", picked);
await page.waitForTimeout(2000);

const linerPresence = await page.evaluate(
  () => (window.__presenceFrames || []).at(-1)?.activities?.[0] ?? null,
);
console.log("liner presence:", JSON.stringify(linerPresence));
if (
  linerPresence?.name === "Liner Website Port By JayJoice" &&
  linerPresence?.status_display_type === 0 &&
  linerPresence?.details === "Test Song"
) {
  ok("Status line=Liner → presence re-sent with the app name + sdt 0");
} else {
  bad("liner presence", JSON.stringify(linerPresence));
}

// --------------------------------------------------------- ai translate ----
await page.getByText("AI Translate", { exact: false }).first().click();
await page.waitForTimeout(1200);
await page.screenshot({ path: "/tmp/v269-04-aitranslate.png" });

const customTile = page.getByText("Custom (OpenAI)", { exact: false }).first();
if ((await customTile.count()) > 0) {
  ok("Custom (OpenAI) provider tile exists");
  await customTile.click();
  await page.waitForTimeout(800);
} else {
  bad("custom tile", "not found");
}

const fillState = await page.evaluate(() => {
  const inputs = Array.from(document.querySelectorAll("input"));
  const pw = inputs.find((el) => el.type === "password");
  const base = inputs.find((el) => el.placeholder === "https://api.openai.com/v1");
  let modelIdx = -1;
  if (base) {
    for (let i = inputs.indexOf(base) - 1; i >= 0; i--) {
      if (inputs[i].type === "text") {
        modelIdx = inputs.indexOf(inputs[i]);
        break;
      }
    }
  }
  return { pwIdx: pw ? inputs.indexOf(pw) : -1, baseIdx: base ? inputs.indexOf(base) : -1, modelIdx };
});
console.log("input indexes:", JSON.stringify(fillState));

const tokenInput = page.locator("input").nth(fillState.pwIdx);
const modelInput = page.locator("input").nth(fillState.modelIdx);
const baseInput = page.locator('input[placeholder="https://api.openai.com/v1"]');
await tokenInput.fill("test-token-123");
await modelInput.fill("mock-model");
await baseInput.fill("http://127.0.0.1:9911/v1");
await page.screenshot({ path: "/tmp/v269-05-filled.png" });

// press the Test button (inside the same section as the Base URL field)
const clicked = await page.evaluate(() => {
  const base = Array.from(document.querySelectorAll("input")).find(
    (el) => el.placeholder === "https://api.openai.com/v1",
  );
  let node = base;
  while (node && node !== document.body) {
    const btn = Array.from(node.querySelectorAll("button")).find((b) =>
      /test/i.test(b.textContent || ""),
    );
    if (btn) {
      btn.click();
      return true;
    }
    node = node.parentElement;
  }
  return false;
});
console.log("test button clicked:", clicked);
await page.waitForTimeout(4000);
await page.screenshot({ path: "/tmp/v269-06-testresult.png" });

const bodyAfter = (await page.locator("body").innerText()) || "";
if (/MOCK TRANSLATED LINE ONE/i.test(bodyAfter)) {
  ok("custom provider Test succeeded end-to-end (mock answer shown)");
} else {
  bad("custom provider test", bodyAfter.slice(0, 300));
}

const mockStats = await (await fetch("http://127.0.0.1:9911/__stats")).json();
const last = mockStats.requests.at(-1) ?? null;
console.log("mock saw:", JSON.stringify(last));
if (
  last &&
  last.authorization === "Bearer test-token-123" &&
  last.model === "mock-model" &&
  last.systemRole
) {
  ok("mock provider received model+token+system prompt");
} else {
  bad("mock provider request", JSON.stringify(mockStats.requests.slice(-2)));
}

// ------------------------------------------------------------- console ----
const realErrors = consoleErrors.filter(
  (e) =>
    !/gstatic/i.test(e) &&
    !/edge\/key/.test(e) &&
    !/favicon/i.test(e) &&
    !/the server responded with a status of 404/.test(e) &&
    !(/the server responded with a status of 401/.test(e) && expected401.length > 0),
);
if (realErrors.length === 0) {
  ok("no unexpected console errors");
} else {
  bad("console errors", realErrors.slice(0, 6).join(" || "));
}

await browser.close();
app.kill();
mock.kill();
console.log(failures.length === 0 ? "\nALL CHECKS PASSED" : `\n${failures.length} CHECK(S) FAILED`);
process.exit(failures.length === 0 ? 0 : 1);
