// Functional test for the Liner web shell updater (public/liner/updater-*.js).
//
// Serves the real built shell on 127.0.0.1 with a switchable version.json and
// drives headless Chromium through the whole contract:
//   1. manifest == baked client version, no history     → NO splash
//   2. manifest bumped                                  → "Update available"
//      splash with the new version and a Download button; persists on reload
//   3. manifest reset to client version                 → NO splash again
//   4. SILENT update (the 2.5.2 fix): manifest == client but the client last
//      ran an OLDER version (liner_client_seen)         → one-time ColorOS
//      "Update successful — What's new" card; "Let's go!" acks it and a
//      reload keeps it gone
//   5. rollback guard: seen version NEWER than client   → NO greeting
//   6. ancient baseline (only old acks/applies)         → NO greeting
//
// One page, one context: every scenario resets storage, seeds what it needs
// and reloads — the updater boots on DOMContentLoaded, so a reload with
// pre-seeded storage reproduces each boot state exactly.
import { chromium } from "playwright";
import { readFileSync, writeFileSync } from "fs";
import http from "http";
import path from "path";

const ROOT = "/home/z/my-project/public/liner";
const PORT = 8977;
const STATE = "/tmp/upd_test_state.json";

const updFile = readFileSync(`${ROOT}/index.html`, "utf8").match(/updater-[a-z0-9]+\.js/)?.[0];
if (!updFile) throw new Error("updater script tag not found in public/liner/index.html");
const CLIENT_VERSION = readFileSync(`${ROOT}/${updFile}`, "utf8").match(/"(\d+\.\d+\.\d+)"/)?.[1];
if (!CLIENT_VERSION) throw new Error("baked client version not found in updater bundle");
console.log("baked client version:", CLIENT_VERSION);

const ASSETS = (() => {
  const files = [
    "index.html", updFile,
    ...readFileSync(`${ROOT}/index.html`, "utf8").matchAll(/(?:src|href)="(\/liner\/[^"]+\.js)"/g),
  ].map((f) => (typeof f === "string" ? f : f[1]));
  return [...new Set(files)].map((p) => ({ path: p, bytes: 0 }));
})();

let version = CLIENT_VERSION;
const writeState = () => writeFileSync(STATE, JSON.stringify({ version }));

const MIME = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".woff": "font/woff" };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/liner/version.json") {
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify({ version, build: "test000", generatedAt: new Date().toISOString(), assets: ASSETS }));
    return;
  }
  const rel = url.pathname.replace(/^\/liner\/?/, "");
  const file = path.join(ROOT, rel || "index.html");
  try {
    const data = readFileSync(file);
    res.writeHead(200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404); res.end("nope");
  }
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));

const browser = await chromium.launch();
const page = await browser.newPage();
const base = `http://127.0.0.1:${PORT}/liner/`;
const fails = [];
const check = (name, cond) => { console.log(`${cond ? "PASS" : "FAIL"}  ${name}`); if (!cond) fails.push(name); };
const splashText = () => page.textContent("#liner-upd").catch(() => "");
const splashOpen = () => page.$("#liner-upd").then((n) => n !== null);

// reset storage, apply the scenario's seeds, reload — a clean boot
async function boot(seeds = {}) {
  await page.goto(base, { waitUntil: "commit" }).catch(() => {});
  await page.waitForTimeout(400);
  await page.evaluate((s) => {
    localStorage.clear();
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
  }, seeds);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
}

// 1) same version, no history → no splash
version = CLIENT_VERSION; writeState();
await boot();
check("no splash when versions match (fresh visitor)", !(await splashOpen()));

// 2) manifest bump → "Update available" splash, persists across reloads
version = bump(CLIENT_VERSION); writeState();
await boot();
await page.waitForSelector("#liner-upd", { timeout: 10000 })
  .then(() => check("splash appears on version bump", true))
  .catch(() => check("splash appears on version bump", false));
check("splash names the new version", (await splashText()).includes(`v${version}`));
check("splash offers Download update", (await page.$("#liner-upd .lu-cta")) !== null);
await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForTimeout(2000);
check("splash persists on reload (client still old)",
  (await splashText()).includes("Update available") && (await splashText()).includes(`v${version}`));

// 3) manifest back to client version → silent boot again
version = CLIENT_VERSION; writeState();
await boot();
check("no splash once manifest matches again", !(await splashOpen()));

// 4) THE 2.5.2 FIX — silent update: the shell document is network-first, so
//    after a deploy the next load already runs the NEW client while the
//    manifest matches it. The baseline (liner_client_seen) is older → the
//    one-time ColorOS "Update successful" card must greet the visitor.
await boot({ liner_client_seen: lower(CLIENT_VERSION, 2) });
await page.waitForSelector("#liner-upd", { timeout: 10000 })
  .then(() => check("silent update greets with the what's-new card", true))
  .catch(() => check("silent update greets with the what's-new card", false));
const greeted = await splashText();
check("greeting says Update successful", greeted.includes("Update successful"));
check("greeting names the running version", greeted.includes(`v${CLIENT_VERSION}`));
check("greeting offers Let's go!", (await page.$("#liner-upd .lu-cta")) !== null);
await page.click("#liner-upd .lu-cta");
await page.waitForTimeout(500);
check("greeting closes on Let's go!", !(await splashOpen()));
await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForTimeout(2000);
check("greeting stays acked after reload", !(await splashOpen()));

// 5) rollback guard: the baseline is NEWER than the running client (deploy
//    rolled back) → never greet
await boot({ liner_client_seen: bump(bump(CLIENT_VERSION)) });
check("no greeting on version rollback", !(await splashOpen()));

// 6) ancient baseline (only old acks/applies) → still an upgrade: greet once
//    (someone jumping from 0.9.0 to 2.5.2 deserves the what's-new card too)
await boot({ liner_client_seen: "0.9.0", liner_whats_new_ack: "0.9.0" });
check("ancient baseline still counts as an upgrade", await splashOpen());

await browser.close();
server.close();
writeState();
if (fails.length) { console.log("FAILED:", fails.join("; ")); process.exit(1); }
console.log("ALL UPDATER FLOW TESTS PASSED");

function bump(v) { const [a, b, c] = v.split(".").map(Number); return `${a}.${b}.${c + 1}`; }
function lower(v, by) { const [a, b, c] = v.split(".").map(Number); return `${a}.${b}.${Math.max(0, c - by)}`; }
