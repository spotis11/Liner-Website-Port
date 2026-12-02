// Diagnose v2: get the notch into the user's actual state (track playing +
// fullscreen lyrics open), and check whether the fan layer booted at all.
import { chromium } from "playwright";

const BASE = "https://liner-web-liner-bot-f3eq.running.sh/liner/";
const logs = [];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1366, height: 850 } });
page.on("console", (m) => logs.push(`[${m.type()}] ${m.text().slice(0, 220)}`));
page.on("pageerror", (e) => logs.push(`[PAGEERROR] ${String(e).slice(0, 300)}`));

await page.goto(BASE, { waitUntil: "load", timeout: 60000 });
await page.waitForTimeout(6000);

const fanBooted = await page.evaluate(() => !!document.querySelector("#liner-fan-css"));
console.log("fan layer booted (liner-fan-css present):", fanBooted);

for (const candidate of ["Continue as guest"]) {
  const btn = page.getByText(candidate, { exact: false }).first();
  if (await btn.count()) await btn.click().catch(() => {});
}
await page.waitForTimeout(5000);

// dump what is clickable on home
const homeBtns = await page.evaluate(() =>
  [...document.querySelectorAll("button")]
    .map((b) => b.getAttribute("aria-label") ?? (b.textContent ?? "").trim().slice(0, 30))
    .filter(Boolean)
    .slice(0, 40),
);
console.log("home buttons:", JSON.stringify(homeBtns));
await page.screenshot({ path: "/tmp/render/fan2-home.png" });

// try search: press "/" or click a search-looking control
const searchBtn = page.locator('button[aria-label*="earch" i], input[type="search"], input[placeholder*="earch" i]').first();
if (await searchBtn.count()) {
  await searchBtn.click().catch(() => {});
  await page.keyboard.type("dynasty", { delay: 40 }).catch(() => {});
  await page.waitForTimeout(4000);
  await page.screenshot({ path: "/tmp/render/fan2-search.png" });
  // click the first result row
  const row = page.locator("[class*='result'] [class*='row'], [class*='result'] button, [role='option']").first();
  if (await row.count()) {
    await row.click().catch(() => {});
    console.log("clicked a search result");
  } else {
    // fallback: press Enter on the query
    await page.keyboard.press("Enter").catch(() => {});
  }
  await page.waitForTimeout(7000);
} else {
  console.log("no search control found");
}

// now the player bar should exist; try playing it if paused
const playNow = page.locator('button[aria-label*="lay" i]').first();
if (await playNow.count()) await playNow.click().catch(() => {});
await page.waitForTimeout(5000);

const fsBtn = page.locator('button[aria-label="Maximize"], button[aria-label*="ullscreen" i], button[aria-label*="yrics" i]').first();
if (await fsBtn.count()) {
  await fsBtn.click().catch(() => {});
  console.log("opened fullscreen");
}
await page.waitForTimeout(6000);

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
    out.pillText = (pill.textContent ?? "").slice(0, 100);
    out.notchContent = [...pill.querySelectorAll("div")].some((d) =>
      [...d.children].some((k) => k.tagName === "DIV" && k.getAttribute("aria-hidden") === "true" && k.childElementCount === 0));
    out.notchButtons = [...pill.querySelectorAll("button")].map((b) => b.getAttribute("aria-label") ?? "").slice(0, 10);
  }
  out.appAiDivs = [...document.querySelectorAll("div")]
    .filter((d) => {
      const cls = typeof d.className === "string" ? d.className : "";
      return cls.includes("top-1.5") && cls.includes("right-1.5") && d.querySelector("button[aria-pressed]");
    })
    .slice(0, 3)
    .map((d) => d.querySelector("button[aria-pressed]")?.getAttribute("aria-label"));
  out.canvasCount = document.querySelectorAll("canvas").length;
  return out;
});
console.log("FAN DIAG:", JSON.stringify(diag, null, 1));
await page.screenshot({ path: "/tmp/render/fan2-fullscreen.png" });

console.log("---console (last 20)---");
for (const l of logs.slice(-20)) console.log(l);
await browser.close();
