// End-to-end update-flow test with LIVE data: the OLD 2.3.0 updater bundle
// (what clients deployed to before this session have cached) is served by a
// local reverse proxy that forwards everything else to the live running.sh
// site. The old updater must poll the live manifest, see 2.3.1 != 2.3.0,
// show the update screen automatically, download the REAL live assets with
// progress, prepare, and reload — the full contract, real bytes end to end.
import { chromium } from "playwright";
import http from "http";
import { readFileSync } from "fs";

const LIVE = "https://liner-web-liner-bot-f3eq.running.sh";
const OLD_UPDATER = readFileSync("/tmp/old_updater.js");
// the version baked into the cached (old) updater bundle this test impersonates
const CLIENT_VERSION = OLD_UPDATER.toString().match(/"(\d+\.\d+\.\d+)"/)?.[1]
  ?? (() => { throw new Error("baked client version not found in old updater"); })();
const MIN_HTML = (upd) =>
  `<!doctype html><html><head><title>liner</title></head><body><div id="app"></div><script src="${upd}"></script></body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/liner/updater-cae2df4039.js") {
    res.writeHead(200, { "content-type": "text/javascript" });
    res.end(OLD_UPDATER);
    return;
  }
  if (url.pathname === "/liner/") {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(MIN_HTML("/liner/updater-cae2df4039.js"));
    return;
  }
  // proxy the rest (version.json + all assets) to the live site
  const target = LIVE + req.url;
  fetch(target, { headers: { "user-agent": "upd-test" } })
    .then(async (up) => {
      const headers = {};
      const ct = up.headers.get("content-type");
      const cl = up.headers.get("content-length");
      if (ct) headers["content-type"] = ct;
      if (cl) headers["content-length"] = cl;
      res.writeHead(up.status, headers);
      res.end(Buffer.from(await up.arrayBuffer()));
    })
    .catch(() => {
      res.writeHead(502);
      res.end("proxy fail");
    });
});
await new Promise((r) => server.listen(8991, "127.0.0.1", r));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const fails = [];
const check = (name, cond, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? " — " + extra : ""}`);
  if (!cond) fails.push(name);
};

const liveManifest = await (await fetch(`${LIVE}/liner/version.json`, { cache: "no-store" })).json();
await page.goto("http://127.0.0.1:8991/liner/", { waitUntil: "load", timeout: 30000 });
await page.waitForSelector("#liner-upd", { timeout: 15000 })
  .then(() => check("update screen auto-triggers for an old client", true))
  .catch(() => check("update screen auto-triggers for an old client", false));
const card = await page.textContent("#liner-upd").catch(() => "");
check(
  `shows v${CLIENT_VERSION} → v${liveManifest.version}`,
  card.includes(`v${CLIENT_VERSION}`) && card.includes(`v${liveManifest.version}`),
);
check("offers the Update button", (await page.$("#liner-upd .lu-btn")) !== null);

// arm the navigation wait BEFORE clicking — the reload can beat the click
const navPromise = page.waitForNavigation({ timeout: 45000 }).then(() => "reloaded").catch(() => "timeout");
await page.click("#liner-upd .lu-btn");
// the download runs over the proxy — catch the progress UI mid-flight
let sawProgress = false;
for (let i = 0; i < 24; i++) {
  await page.waitForTimeout(250);
  const st = await page.evaluate(() => {
    const fill = document.querySelector("#liner-upd .lu-fill");
    const log = document.querySelector("#liner-upd .lu-log");
    return { w: fill ? fill.style.width : null, logLines: log ? log.children.length : 0 };
  }).catch(() => null);
  if (st && st.w && st.w !== "0%" && st.w !== "") sawProgress = true;
  if (!st) break; // page navigated (reload) — flow reached the end
}
check("download shows real progress + logs", sawProgress);
const navResult = await navPromise;
check("auto-reload after download + prepare", navResult === "reloaded");
await page.waitForTimeout(1500);
const after = await page.textContent("#liner-upd").catch(() => "");
check("update screen returns after reload (simulated client is still 2.3.0)", after.includes("New update available"));

await browser.close();
server.close();
if (fails.length) { console.log("FAILED:", fails.join("; ")); process.exit(1); }
console.log("LIVE UPDATE FLOW: ALL CHECKS PASSED");
