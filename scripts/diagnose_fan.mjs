// Diagnose the fan layer injections (Styles beside Genius, AI Translate corner)
// against the LIVE running.sh deployment: drive guest → play a track → open the
// fullscreen lyrics view, capture ALL console messages / page errors, and dump
// exactly what each fan-features.ts heuristic sees in the real DOM.
import { chromium } from "playwright";

const BASE = "https://liner-web-liner-bot-f3eq.running.sh/liner/";
const logs = [];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1366, height: 850 } });
page.on("console", (m) => logs.push(`[${m.type()}] ${m.text().slice(0, 300)}`));
page.on("pageerror", (e) => logs.push(`[PAGEERROR] ${String(e).slice(0, 400)}`));

await page.goto(BASE, { waitUntil: "load", timeout: 60000 });
await page.waitForTimeout(6000);

// guest login (bottom of the login card)
for (const candidate of ["Continue as guest", "continue as guest", "Guest"]) {
  const btn = page.getByText(candidate, { exact: false }).first();
  if (await btn.count()) {
    await btn.click().catch(() => {});
    console.log("clicked guest via text:", candidate);
    break;
  }
}
await page.waitForTimeout(6000);

// start playback: find a play-looking control on home
const playInfo = await page.evaluate(() => {
  const btns = [...document.querySelectorAll("button")];
  const plays = btns.filter((b) => /play|listen|wave|shuffle/i.test(b.getAttribute("aria-label") ?? b.getAttribute("title") ?? ""));
  return plays.slice(0, 8).map((b) => b.getAttribute("aria-label") ?? b.getAttribute("title"));
});
console.log("play candidates:", JSON.stringify(playInfo));
const playBtn = page.locator('button[aria-label*="lay" i]').first();
if (await playBtn.count()) {
  await playBtn.click().catch((e) => console.log("play click failed:", e.message.slice(0, 120)));
  console.log("clicked a play control");
} else {
  // fallback: click the first track card / row
  const card = page.locator("[class*='track'], [class*='card']").first();
  await card.click().catch(() => {});
  console.log("clicked a card fallback");
}
await page.waitForTimeout(8000);

// open the fullscreen lyrics view
const fsInfo = await page.evaluate(() => {
  const btns = [...document.querySelectorAll("button")];
  const hits = btns.filter((b) => {
    const l = (b.getAttribute("aria-label") ?? b.getAttribute("title") ?? "") + " " + (b.textContent ?? "");
    return /lyrics|fullscreen|expand|maximi/i.test(l);
  });
  return hits.slice(0, 8).map((b) => ({ aria: b.getAttribute("aria-label"), title: b.getAttribute("title"), text: (b.textContent ?? "").slice(0, 40) }));
});
console.log("fullscreen candidates:", JSON.stringify(fsInfo));
const fsBtn = page.locator('button[aria-label*="yrics" i], button[aria-label*="ullscreen" i], button[aria-label*="xpand" i]').first();
if (await fsBtn.count()) {
  await fsBtn.click().catch((e) => console.log("fullscreen click failed:", e.message.slice(0, 120)));
  console.log("clicked fullscreen control");
}
await page.waitForTimeout(6000);

// ---- the fan-layer heuristics, verbatim, in the real DOM ----
const diag = await page.evaluate(() => {
  const out = {};
  out.fanStyles = !!document.querySelector('[data-liner-fan="styles"]');
  out.fanAiCorner = !!document.querySelector('[data-liner-fan="ai-corner"]');
  // offsetPillContainer()
  out.pill = null;
  for (const d of document.querySelectorAll("div")) {
    const cls = typeof d.className === "string" ? d.className : "";
    if (cls.includes("absolute") && cls.includes("top-1.5") && cls.includes("left-1/2") &&
        cls.includes("pointer-events-none") && (d.textContent ?? "").includes("s")) {
      out.pill = cls.slice(0, 120);
      out.pillText = (d.textContent ?? "").slice(0, 80);
      break;
    }
  }
  // notchContent(): div with an empty aria-hidden divider child
  out.notchContent = false;
  out.dividers = 0;
  if (out.pill !== null) {
    const pill = [...document.querySelectorAll("div")].find((d) => {
      const cls = typeof d.className === "string" ? d.className : "";
      return cls.includes("absolute") && cls.includes("top-1.5") && cls.includes("left-1/2") &&
        cls.includes("pointer-events-none") && (d.textContent ?? "").includes("s");
    });
    for (const d of pill.querySelectorAll("div")) {
      const hasDivider = [...d.children].some((k) => k.tagName === "DIV" && k.getAttribute("aria-hidden") === "true" && k.childElementCount === 0);
      if (hasDivider) { out.notchContent = true; break; }
    }
  }
  out.geniusBtn = !!document.querySelector('button[aria-label*="Genius"]');
  // injectAiCorner appButton veto: any div with top-1.5 right-1.5 holding an aria-pressed button
  out.appAiDivs = [...document.querySelectorAll("div")]
    .filter((d) => {
      const cls = typeof d.className === "string" ? d.className : "";
      return cls.includes("top-1.5") && cls.includes("right-1.5") && d.querySelector("button[aria-pressed]");
    })
    .slice(0, 4)
    .map((d) => ({ cls: (typeof d.className === "string" ? d.className : "").slice(0, 100), btn: d.querySelector("button[aria-pressed]")?.getAttribute("aria-label") }));
  // the actual notch buttons visible
  out.notchButtons = [...document.querySelectorAll("div[class*='top-1.5'] button")]
    .slice(0, 10)
    .map((b) => b.getAttribute("aria-label") ?? (b.textContent ?? "").slice(0, 20));
  // canvases = fullscreen lyrics present?
  out.canvasCount = document.querySelectorAll("canvas").length;
  return out;
});
console.log("FAN DIAG:", JSON.stringify(diag, null, 1));
await page.screenshot({ path: "/tmp/render/fan-diag.png" });

console.log("---console log (last 25)---");
for (const l of logs.slice(-25)) console.log(l);
await browser.close();
