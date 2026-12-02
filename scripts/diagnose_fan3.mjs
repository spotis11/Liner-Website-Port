// Diagnose v3: local standalone server (real backend, real markup).
// guest → play a track → open fullscreen lyrics → run the fan heuristics.
import { chromium } from "playwright";

const BASE = "http://127.0.0.1:3100/liner";
const logs = [];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1366, height: 850 } });
page.on("console", (m) => logs.push(`[${m.type()}] ${m.text().slice(0, 200)}`));
page.on("pageerror", (e) => logs.push(`[PAGEERROR] ${String(e).slice(0, 300)}`));

await page.goto(BASE, { waitUntil: "load", timeout: 60000 });
await page.waitForTimeout(6000);
const guest = page.getByText("Continue as guest", { exact: false }).first();
if (await guest.count()) await guest.click().catch(() => {});
await page.waitForTimeout(5000);

// start playback via the wave hero Play
const play = page.locator('button[aria-label="Play"], button:has-text("Play")').first();
console.log("play button count:", await play.count());
if (await play.count()) await play.click().catch((e) => console.log("play failed:", e.message.slice(0, 100)));
await page.waitForTimeout(9000);
await page.screenshot({ path: "/tmp/render/fan3-playing.png" });

// player bar buttons (exclude the hidden window controls)
const barBtns = await page.evaluate(() => {
  const skip = (b) => b.closest("[data-window-controls]") !== null;
  return [...document.querySelectorAll("button")]
    .filter((b) => !skip(b))
    .map((b) => ({ a: b.getAttribute("aria-label"), t: (b.textContent ?? "").trim().slice(0, 20) }))
    .filter((x) => x.a || x.t)
    .slice(0, 40);
});
console.log("buttons now:", JSON.stringify(barBtns));

// open fullscreen: the expand control in the player bar
const expand = page
  .locator('button[aria-label*="xpand" i], button[aria-label*="ullscreen" i], button[aria-label*="Open now playing" i], button[aria-label*="ow playing" i]')
  .first();
console.log("expand candidate count:", await expand.count());
if (await expand.count()) await expand.click().catch((e) => console.log("expand failed:", e.message.slice(0, 100)));
await page.waitForTimeout(7000);

const diag = await page.evaluate(() => {
  const out = { fanCss: !!document.querySelector("#liner-fan-css") };
  out.fanStyles = !!document.querySelector('[data-liner-fan="styles"]');
  out.fanAiCorner = !!document.querySelector('[data-liner-fan="ai-corner"]');
  const pill = [...document.querySelectorAll("div")].find((d) => {
    const cls = typeof d.className === "string" ? d.className : "";
    return cls.includes("absolute") && cls.includes("top-1.5") && cls.includes("left-1/2") &&
      cls.includes("pointer-events-none") && (d.textContent ?? "").includes("s");
  });
  out.pillFound = !!pill;
  if (pill) {
    out.pillText = (pill.textContent ?? "").slice(0, 120);
    const content = [...pill.querySelectorAll("div")].find((d) =>
      [...d.children].some((k) => k.tagName === "DIV" && k.getAttribute("aria-hidden") === "true" && k.childElementCount === 0));
    out.notchContentFound = !!content;
    if (content) {
      out.notchButtons = [...content.querySelectorAll("button")].map((b) => b.getAttribute("aria-label")).slice(0, 10);
      out.notchHTML = content.outerHTML.slice(0, 1200);
    }
  } else {
    // dump anything top-center to see what the notch looks like now
    out.topCandidates = [...document.querySelectorAll("div")]
      .filter((d) => (typeof d.className === "string" ? d.className : "").includes("top-1.5"))
      .slice(0, 5)
      .map((d) => ({ cls: (typeof d.className === "string" ? d.className : "").slice(0, 110), text: (d.textContent ?? "").slice(0, 60) }));
  }
  return out;
});
console.log("FAN DIAG:", JSON.stringify(diag, null, 1));
await page.screenshot({ path: "/tmp/render/fan3-fullscreen.png" });
console.log("---console (last 14)---");
for (const l of logs.slice(-14)) console.log(l);
await browser.close();
