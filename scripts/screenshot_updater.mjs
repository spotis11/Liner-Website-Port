// Screenshot the updater splash in both phases for a visual check.
import { chromium } from "playwright";
import { readFileSync, writeFileSync } from "fs";
import http from "http";
import path from "path";

const ROOT = "/home/z/my-project/public/liner";
const PORT = 8978;
const updFile = readFileSync(`${ROOT}/index.html`, "utf8").match(/updater-[a-z0-9]+\.js/)?.[0];
const CLIENT_VERSION = readFileSync(`${ROOT}/${updFile}`, "utf8").match(/"(\d+\.\d+\.\d+)"/)?.[1];
let version = CLIENT_VERSION;
const ASSETS = [...readFileSync(`${ROOT}/index.html`, "utf8").matchAll(/(?:src|href)="(\/liner\/[^"]+\.js)"/g)].map((m) => ({ path: m[1], bytes: 0 }));
const MIME = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".woff2": "font/woff2" };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/liner/version.json") {
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify({ version, build: "shot000", generatedAt: new Date().toISOString(), assets: ASSETS }));
    return;
  }
  const rel = url.pathname.replace(/^\/liner\/?/, "") || "index.html";
  try {
    const data = readFileSync(path.join(ROOT, rel));
    res.writeHead(200, { "content-type": MIME[path.extname(rel)] ?? "application/octet-stream" });
    res.end(data);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
version = "2.4.0";
await page.goto(`http://127.0.0.1:${PORT}/liner/`, { waitUntil: "load" });
await page.waitForSelector("#liner-upd", { timeout: 8000 });
await page.waitForTimeout(900);
await page.screenshot({ path: "/tmp/render/updater-available.png" });
await page.click("#liner-upd .lu-btn");
await page.waitForTimeout(1400);
await page.screenshot({ path: "/tmp/render/updater-downloading.png" });
await browser.close();
server.close();
console.log("shots saved");
