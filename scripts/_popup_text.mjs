import { chromium } from "playwright";
const BASE = "https://liner-web-liner-bot-f3eq.running.sh";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.addInitScript(() => { localStorage.setItem("liner_client_seen", "2.5.2"); });
await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(9000);
const info = await page.evaluate(() => {
  const el = document.querySelector("#liner-upd");
  if (!el) return "(no popup)";
  const clone = el.cloneNode(true);
  clone.querySelectorAll("style").forEach(s => s.remove());
  return (clone.textContent ?? "").replace(/\s+/g, " ").slice(0, 500);
});
console.log("POPUP TEXT:", info);
await page.screenshot({ path: "/tmp/live-popup2.png" });
await browser.close();
