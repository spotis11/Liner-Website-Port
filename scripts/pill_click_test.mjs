import { chromium } from "playwright";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("request", (r) => {
  if (r.url().includes("/api/lyrics-sync")) console.log("[net]", r.method(), r.url().slice(0, 120));
});
await page.goto("http://127.0.0.1:3111", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(8000);
await page.evaluate(() => {
  const nodes = [...document.querySelectorAll("button, [role='button']")]
    .filter((n) => (n.textContent ?? "").toLowerCase().includes("guest") && n.offsetParent);
  nodes[0]?.click();
});
await page.waitForTimeout(5000);
await page.keyboard.press("/");
await page.waitForTimeout(800);
await page.keyboard.type("Pata Pata");
await page.keyboard.press("Enter");
await page.waitForTimeout(6000);
await page.evaluate(() => {
  const buttons = [...document.querySelectorAll("[role='button']")];
  const target = buttons.find((n) => (n.textContent ?? "").toLowerCase().includes("pata pata"));
  target?.click();
});
await page.waitForTimeout(9000);
await page.evaluate(() => document.querySelector('[aria-label="Open player"]')?.click());
await page.waitForTimeout(3000);

const pillText = () => page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label'));
  const target = [...document.querySelectorAll('button[aria-label]')].find(b =>
    /sync/i.test(b.getAttribute('aria-label') ?? ""));
  return target ? target.textContent?.trim() : "(no pill)";
});
console.log("pill before click:", await pillText());
const clicked = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button[aria-label]')].find(b =>
    /liner sync/i.test(b.getAttribute('aria-label') ?? ""));
  if (!btn) return false;
  btn.click();
  return true;
});
console.log("clicked pill:", clicked);
await page.waitForTimeout(1500);
console.log("pill right after click:", await pillText());
await page.waitForTimeout(12000);
console.log("pill 12s later:", await pillText());
const lyricsNow = await page.evaluate(() => {
  const el = document.querySelector("div.absolute.top-1\\.5.left-1\\/2");
  return el ? el.textContent?.slice(0, 120) : "(no center notch)";
});
console.log("center notch now:", lyricsNow);
await page.screenshot({ path: "/tmp/pill-click.png", clip: { x: 1440 - 480, y: 0, width: 480, height: 90 } });
await browser.close();
