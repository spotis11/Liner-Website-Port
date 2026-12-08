// Visual check: the Romanize row in the fullscreen lyrics canvas
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:3111";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.addInitScript(() => {
  localStorage.setItem("liner_client_seen", "2.6.0");
  localStorage.setItem("liner_whats_new_ack", "2.6.0");
});
let romanizeResult = "";
page.on("response", async (r) => {
  if (r.url().includes("/api/ai-translate") && r.request().method() === "POST") {
    try {
      const body = await r.request().postDataJSON();
      if (body.targetLang === "romanize") {
        const res = await r.json().catch(() => null);
        romanizeResult = JSON.stringify((res?.lines ?? []).slice(0, 3));
      }
    } catch {}
  }
});
await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(9000);
await page.evaluate(() => {
  const nodes = [...document.querySelectorAll("button, [role='button']")]
    .filter((n) => (n.textContent ?? "").toLowerCase().includes("guest") && n.offsetParent);
  nodes[0]?.click();
});
await page.waitForTimeout(5000);
await page.keyboard.press("/");
await page.waitForTimeout(1000);
await page.keyboard.type("PSY Gangnam Style");
await page.keyboard.press("Enter");
await page.waitForTimeout(6000);
await page.evaluate(() => {
  const buttons = [...document.querySelectorAll("[role='button']")];
  const target = buttons.find((n) => {
    const t = (n.textContent ?? "").toLowerCase();
    return t.includes("gangnam") && t.includes("psy") && !t.includes("hardtekk") && !t.includes("soundcloud");
  }) ?? buttons.find((n) => (n.textContent ?? "").toLowerCase().includes("gangnam"));
  target?.click();
});
await page.waitForTimeout(15000); // lyrics + translation + romanize round-trips
await page.evaluate(() => {
  const nodes = [...document.querySelectorAll("button")]
    .filter((n) => (n.textContent ?? "").trim().toLowerCase() === "not now" && n.offsetParent);
  nodes[0]?.click();
});
console.log("romanize result:", romanizeResult || "(none captured)");
// dismiss the YouTube BotGuard dialog if it is blocking the view
await page.evaluate(() => {
  const nodes = [...document.querySelectorAll("button")]
    .filter((n) => (n.textContent ?? "").trim().toLowerCase() === "not now" && n.offsetParent);
  nodes[0]?.click();
});
await page.waitForTimeout(1500);
// fullscreen player (works while paused) + lyrics pane on
await page.keyboard.press("f");
await page.waitForTimeout(2500);
await page.evaluate(() => {
  const nodes = [...document.querySelectorAll("button, [role='button']")]
    .filter((n) => (n.textContent ?? "").toLowerCase().includes("lyrics") && n.offsetParent);
  nodes[0]?.click();
});
await page.waitForTimeout(6000);
await page.screenshot({ path: "/tmp/local-romanize-lyrics.png" });
await browser.close();
console.log("screenshot saved");
