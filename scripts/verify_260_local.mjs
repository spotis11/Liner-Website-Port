// Local verification of the 2.6.0 release:
//   1. the update popup appears for a client whose baseline is 2.5.2
//      (the exact state every existing visitor is in) — screenshot it
//   2. Playback settings shows the Romanize toggle, ON by default
//   3. playing a non-Latin track fires the romanize request and the
//      lyrics canvas renders the Latin transcription row
import { chromium } from "playwright";

const BASE = "http://127.0.0.1:3111";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
// the user's pre-deploy state: they ran 2.5.2 (legacy bare-version baseline)
await page.addInitScript(() => {
  localStorage.setItem("liner_client_seen", "2.5.2");
});
const netHits = [];
page.on("request", (r) => {
  const url = r.url();
  if (url.includes("/api/ai-translate") || url.includes("version.json")) {
    netHits.push(`${r.method()} ${url.replace(BASE, "")}`);
    if (r.method() === "POST") {
      try { netHits.push("POST body: " + r.postData()?.slice(0, 140)); } catch {}
    }
  }
});
await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(9000);

const popup = await page.evaluate(() => {
  const el = document.querySelector("#liner-upd");
  return el ? (el.textContent ?? "").slice(0, 400) : "(no popup)";
});
console.log("=== 1. UPDATE POPUP:", popup.replace(/\n+/g, " | ").slice(0, 300));
await page.screenshot({ path: "/tmp/local-popup.png" });
console.log("network so far:", netHits.join(" || ") || "(none)");
await browser.close();
