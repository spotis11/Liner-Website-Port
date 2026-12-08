// Phase 2: Romanize — toggle in Playback settings (ON by default) + the
// full pipeline on a non-Latin track (request fires, canvas renders the row)
import { chromium } from "playwright";

const BASE = "http://127.0.0.1:3111";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
// returning 2.6.0 client (popup already handled) so we land in the app
await page.addInitScript(() => {
  localStorage.setItem("liner_client_seen", "2.6.0");
  localStorage.setItem("liner_whats_new_ack", "2.6.0");
});
const romanizeHits = [];
page.on("request", (r) => {
  if (r.url().includes("/api/ai-translate")) {
    romanizeHits.push(r.postData()?.slice(0, 220) ?? "POST");
  }
});
page.on("response", async (r) => {
  if (r.url().includes("/api/ai-translate") && r.request().method() === "POST") {
    try {
      const body = await r.json();
      console.log("[romanize response] first lines:", JSON.stringify((body.lines ?? []).slice(0, 3)));
    } catch { console.log("[romanize response] unreadable"); }
  }
});
await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(9000);

// guest login
await page.evaluate(() => {
  const nodes = [...document.querySelectorAll("button, [role='button']")]
    .filter((n) => (n.textContent ?? "").toLowerCase().includes("guest") && n.offsetParent);
  nodes[0]?.click();
});
await page.waitForTimeout(5000);

// open settings via its route (AppFrame watches #/settings)
await page.evaluate(() => {
  window.location.hash = "/settings";
});
await page.waitForTimeout(2500);
const settingsOpened = await page.evaluate(() => {
  const dlg = document.querySelector("[role='dialog']");
  return dlg ? dlg.textContent?.slice(0, 80) : "(no settings dialog)";
});
console.log("settings:", settingsOpened);
const playback = await page.evaluate(() => {
  const nodes = [...document.querySelectorAll("button, [role='tab']")]
    .filter((n) => (n.textContent ?? "").toLowerCase().includes("playback") && n.offsetParent);
  nodes[0]?.click();
  return nodes.length > 0;
});
await page.waitForTimeout(1500);
const romanizeRow = await page.evaluate(() => {
  const text = document.body.innerText;
  const hasRow = text.includes("Romanize lyrics");
  // the toggle right after the title
  const switches = [...document.querySelectorAll("[role='switch'], button[aria-checked]")];
  const row = switches.find((s) => {
    const rowEl = s.closest("div[class*='flex']");
    return rowEl && rowEl.textContent?.includes("Romanize");
  });
  return {
    hasRow,
    toggleState: row ? (row.getAttribute("aria-checked") ?? "?") : "(not found)",
  };
});
console.log("=== 2. ROMANIZE TOGGLE:", JSON.stringify(romanizeRow));
await page.screenshot({ path: "/tmp/local-romanize-toggle.png" });
// close settings
await page.keyboard.press("Escape");
await page.waitForTimeout(1000);

// play a Korean track (non-Latin lyrics) and open the fullscreen lyrics
await page.keyboard.press("/");
await page.waitForTimeout(1000);
await page.keyboard.type("Gangnam Style");
await page.keyboard.press("Enter");
await page.waitForTimeout(6000);
await page.evaluate(() => {
  const buttons = [...document.querySelectorAll("[role='button']")];
  const target = buttons.find((n) => (n.textContent ?? "").toLowerCase().includes("gangnam"));
  target?.click();
});
await page.waitForTimeout(12000); // lyrics + translation + romanize pipeline
console.log("=== 3. romanize requests:", romanizeHits.length, romanizeHits.slice(0, 2));
await page.evaluate(() => document.querySelector('[aria-label="Open player"]')?.click());
await page.waitForTimeout(6000);
await page.screenshot({ path: "/tmp/local-romanize-lyrics.png", fullPage: false });
await browser.close();
console.log("done");
