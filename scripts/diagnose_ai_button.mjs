// Why is the app's own AI Translate button invisible in the fullscreen player?
// Guest → start playback → force the /player route → inspect the top-right
// corner DOM with bounding boxes and the fan layer state.
import { chromium } from "playwright";

const BASE = "https://liner-web-liner-bot-f3eq.running.sh/liner/";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1366, height: 850 } });
page.on("pageerror", (e) => console.log("[pageerror]", String(e).slice(0, 150)));

await page.goto(BASE, { waitUntil: "load", timeout: 60000 });
await page.waitForTimeout(6000);
const guest = page.getByText("Continue as guest", { exact: false }).first();
if (await guest.count()) await guest.click().catch(() => {});
await page.waitForTimeout(5000);

// click the MyWave hero Play, then any play-looking control again
for (const sel of ['button:has-text("Play")', 'button[aria-label*="play" i]']) {
  const b = page.locator(sel).first();
  if (await b.count()) {
    await b.click().catch(() => {});
    await page.waitForTimeout(6000);
  }
}
// force the fullscreen route
await page.evaluate(() => {
  location.hash = "#/player";
});
await page.waitForTimeout(7000);

const diag = await page.evaluate(() => {
  const out = { url: location.hash };
  out.hasCanvas = document.querySelectorAll("canvas").length;
  // any element whose classes mention top-1.5 + right-1.5
  out.corners = [...document.querySelectorAll("div")]
    .filter((d) => {
      const c = typeof d.className === "string" ? d.className : "";
      return c.includes("top-1.5") && c.includes("right-1.5");
    })
    .slice(0, 6)
    .map((d) => {
      const r = d.getBoundingClientRect();
      const btn = d.querySelector("button");
      const br = btn ? btn.getBoundingClientRect() : null;
      return {
        cls: (typeof d.className === "string" ? d.className : "").slice(0, 80),
        z: getComputedStyle(d).zIndex,
        rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
        childBtn: btn
          ? {
              label: (btn.getAttribute("aria-label") ?? "").slice(0, 60),
              pressed: btn.getAttribute("aria-pressed"),
              rect: br ? { x: Math.round(br.x), y: Math.round(br.y), w: Math.round(br.width), h: Math.round(br.height) } : null,
            }
          : null,
        childCount: d.children.length,
      };
    });
  // the app's own AI button by aria-label prefix
  const ai = [...document.querySelectorAll("button")].filter((b) => (b.getAttribute("aria-label") ?? "").startsWith("AI Translate"));
  out.appAiButtons = ai.map((b) => {
    const r = b.getBoundingClientRect();
    let anc = b.parentElement;
    const chain = [];
    while (anc && chain.length < 6) {
      const ar = anc.getBoundingClientRect();
      const cs = getComputedStyle(anc);
      chain.push({
        tag: anc.tagName,
        cls: (typeof anc.className === "string" ? anc.className : "").slice(0, 60),
        rect: { w: Math.round(ar.width), h: Math.round(ar.height) },
        overflow: cs.overflow,
        display: cs.display,
        opacity: cs.opacity,
      });
      anc = anc.parentElement;
    }
    return { label: b.getAttribute("aria-label").slice(0, 50), rect: { w: Math.round(r.width), h: Math.round(r.height) }, chain };
  });
  // fan layer state
  out.fanStyles = !!document.querySelector('[data-liner-fan="styles"]');
  out.fanCorner = !!document.querySelector('[data-liner-fan="ai-corner"]');
  // what's actually at the top-right pixel?
  const probe = document.elementFromPoint(1330, 20);
  out.atTopRight = probe ? { tag: probe.tagName, cls: (typeof probe.className === "string" ? probe.className : "").slice(0, 70) } : null;
  return out;
});
console.log(JSON.stringify(diag, null, 1));
await page.screenshot({ path: "/tmp/render/fan4-player.png" });
await browser.close();
