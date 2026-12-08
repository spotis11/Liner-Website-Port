// Repro: play "Pata Pata" on the LIVE site, open the fullscreen player,
// and dump every signal that decides the Liner Sync pill's visibility:
//   - corner DOM (is the pill mounted?)
//   - the lyrics IndexedDB cache record (claimed syncLevel / rawFormat / sample)
//   - window.__linerFanState (current track + playback status)
//   - the notch provider chip (what sync level the UI displays)
import { chromium } from "playwright";

const BASE = "https://liner-web-liner-bot-f3eq.running.sh";
const SHOT = "/tmp/repro-full.png";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("console", (m) => {
  const t = m.text();
  if (/error|fail|503|404|sync/i.test(t)) console.log("[console]", t.slice(0, 180));
});
await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(9000); // boot + SW + fonts

// the update greeting may appear for returning clients — dismiss if so
const cta = await page.$("#liner-upd .lu-cta");
if (cta) { console.log("[updater] greeting visible — dismissing"); await cta.click().catch(() => {}); await page.waitForTimeout(800); }

// the app boots to the login page — continue as guest to reach the player
if (page.url().includes("/login")) {
  const ok = await page.evaluate(() => {
    const nodes = [...document.querySelectorAll("button, [role='button']")]
      .filter((n) => (n.textContent ?? "").toLowerCase().includes("guest") && n.offsetParent);
    if (!nodes.length) return false;
    nodes[0].click();
    return true;
  });
  console.log("[auth] guest clicked:", ok);
  await page.waitForTimeout(6000);
  console.log("[auth] URL now:", page.url());
  console.log(
    "[auth] page head:",
    (await page.evaluate(() => document.body.innerText)).slice(0, 220).replace(/\n+/g, " | "),
  );
}

// search — the app's "/" shortcut opens the search overlay (autoFocus input)
await page.keyboard.press("/");
await page.waitForTimeout(1200);
await page.keyboard.type("Pata Pata");
await page.keyboard.press("Enter");
await page.waitForTimeout(6000); // results view

// result rows render as role="button" cards — click the first matching one
const clicked = await page.evaluate(() => {
  const buttons = [...document.querySelectorAll("[role='button']")];
  const target = buttons.find((n) =>
    (n.textContent ?? "").toLowerCase().includes("pata pata"),
  );
  if (!target) return "(none)";
  target.click();
  return (target.textContent ?? "").slice(0, 90);
});
console.log("clicked result:", clicked);
await page.waitForTimeout(9000); // playback + lyrics fetch

const state = await page.evaluate(() => window.__linerFanState ?? null);
console.log("fanState:", JSON.stringify(state)?.slice(0, 300));

// dump the lyrics cache
const lyricsRecords = await page.evaluate(async () => {
  const db = await new Promise((res, rej) => {
    const rq = indexedDB.open("liner_db_v1");
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  });
  const records = await new Promise((res, rej) => {
    const tx = db.transaction("lyrics", "readonly");
    const rq = tx.objectStore("lyrics").getAll();
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  });
  return records.map((r) => ({
    trackId: r.trackId,
    syncLevel: r.syncLevel,
    activeProvider: r.activeProvider,
    rawFormat: r.rawFormat,
    providers: (r.availableProviders ?? []).map((p) => ({ provider: p.provider, syncLevel: p.syncLevel, format: p.candidate?.lyrics?.format, contentKind: p.candidate?.contentKind })),
    rawSample: (r.rawLyrics ?? "").slice(0, 200),
  }));
});
console.log("lyrics cache:", JSON.stringify(lyricsRecords, null, 1).slice(0, 1600));

// open the fullscreen player
const cover = await page.$('[aria-label="Open player"]');
if (!cover) throw new Error("no Open player cover found");
await cover.click();
await page.waitForTimeout(3500);

const corner = await page.evaluate(() => {
  const el = document.querySelector("div.absolute.top-1\\.5.right-1\\.5");
  return el ? el.innerHTML.slice(0, 400) : "(corner container not found)";
});
console.log("corner:", corner);
const pillVisible = await page.evaluate(() => document.body.innerText.includes("Liner Sync"));
console.log("'Liner Sync' text on page:", pillVisible);
await page.screenshot({ path: SHOT });
console.log("screenshot:", SHOT);

await browser.close();
