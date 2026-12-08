import { chromium } from "playwright";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (e) => console.log("[pageerror]", String(e).slice(0, 300)));
await page.goto("http://127.0.0.1:3111", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(8000);
await page.evaluate(() => {
  const nodes = [...document.querySelectorAll("button, [role='button']")]
    .filter((n) => (n.textContent ?? "").toLowerCase().includes("guest") && n.offsetParent);
  nodes[0]?.click();
});
await page.waitForTimeout(5000);
await page.keyboard.press("/");
await page.waitForTimeout(1000);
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
await page.waitForTimeout(4000);

const dump = await page.evaluate(() => {
  const el = document.querySelector("div.absolute.top-1\\.5.right-1\\.5");
  if (!el) return "(no corner)";
  return {
    outer: el.outerHTML.slice(0, 3200),
    text: el.textContent,
    rect: el.getBoundingClientRect().toJSON(),
  };
});
console.log("corner text:", JSON.stringify(dump.text));
console.log("corner rect:", JSON.stringify(dump.rect));
console.log("corner HTML:", dump.outer);
// the notch provider chip in the top-center notch (sync level the UI shows)
const notchCenter = await page.evaluate(() => {
  const el = document.querySelector("div.absolute.top-1\\.5.left-1\\/2");
  return el ? el.textContent?.slice(0, 200) : "(no center notch)";
});
console.log("center notch text:", JSON.stringify(notchCenter));
await page.screenshot({ path: "/tmp/repro-corner.png", clip: { x: 1440 - 420, y: 0, width: 420, height: 90 } });
console.log("crop saved");
await browser.close();
