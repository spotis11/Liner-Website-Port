// Functional test for the Liner web shell updater (public/liner/updater-*.js).
//
// Serves the real built shell on 127.0.0.1 with a switchable version.json and
// drives headless Chromium through the whole contract:
//   1. manifest version == baked client version  → NO splash, app boots bare
//   2. manifest version bumped                    → splash "New update available"
//   3. click "Update now"                         → download (progress+logs) →
//      "Getting ready…"                            → automatic reload
//   4. after reload, manifest bumped again        → splash returns (old client)
//   5. manifest reset to client version           → NO splash again
//
// The baked client version is extracted from the published updater bundle.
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

// 1) same version → no splash
writeState();
await page.goto(base, { waitUntil: "load" });
await page.waitForTimeout(2500);
check("no splash when versions match", (await page.$("#liner-upd")) === null);

// 2) version bump → splash appears automatically with both versions
version = bump(CLIENT_VERSION); writeState();
await page.reload({ waitUntil: "load" });
await page.waitForSelector("#liner-upd", { timeout: 10000 }).then(() => check("splash appears on version bump", true))
  .catch(() => check("splash appears on version bump", false));
const card = await page.textContent("#liner-upd").catch(() => "");
check("splash names old → new version", card.includes(`v${CLIENT_VERSION}`) && card.includes(`v${version}`));
check("splash offers Update button", (await page.$("#liner-upd .lu-btn")) !== null);

// 3) click → download → getting ready → auto reload; after reload the client
//    is still the old version, so the splash returns for the new one
await page.click("#liner-upd .lu-btn");
await page.waitForNavigation({ timeout: 20000 }).then(() => check("auto-reload after prepare", true))
  .catch(() => check("auto-reload after prepare", false));
await page.waitForTimeout(1500);
const after = await page.textContent("#liner-upd").catch(() => "");
check("splash returns after reload (client still old)", after.includes("New update available") && after.includes(`v${version}`));

// 4) manifest back to client version → silent boot
version = CLIENT_VERSION; writeState();
await page.reload({ waitUntil: "load" });
await page.waitForTimeout(2000);
check("no splash once manifest matches again", (await page.$("#liner-upd")) === null);

await browser.close();
server.close();
writeState();
if (fails.length) { console.log("FAILED:", fails.join("; ")); process.exit(1); }
console.log("ALL UPDATER FLOW TESTS PASSED");

function bump(v) { const [a, b, c] = v.split(".").map(Number); return `${a}.${b}.${c + 1}`; }
