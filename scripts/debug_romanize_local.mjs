import { chromium } from "playwright";
const BASE = "http://127.0.0.1:3111";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.addInitScript(() => {
  localStorage.setItem("liner_client_seen", "2.6.0");
  localStorage.setItem("liner_whats_new_ack", "2.6.0");
});
const hits = [];
page.on("request", (r) => {
  if (r.url().includes("/api/ai-translate") && r.method() === "POST") {
    hits.push("POST " + (r.postData() ?? "").slice(0, 120));
  }
});
page.on("response", async (r) => {
  if (r.url().includes("/api/ai-translate") && r.request().method() === "POST") {
    try {
      const b = await r.json();
      hits.push("RESP lines[0..2]: " + JSON.stringify((b.lines ?? []).slice(0, 3)));
    } catch { hits.push("RESP unreadable"); }
  }
});
page.on("request", (r) => {
  const u = r.url();
  if (u.includes("/api/ai-translate") || /lyrics/.test(u)) {
    hits.push(`${r.method()} ${u.replace(BASE, "").slice(0, 110)}`);
  }
});
page.on("console", (m) => {
  const t = m.text();
  if (/romaniz|error|failed/i.test(t)) console.log("[console]", t.slice(0, 200));
});
page.on("pageerror", (e) => console.log("[pageerror]", String(e).slice(0, 300)));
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
const clicked = await page.evaluate(() => {
  const buttons = [...document.querySelectorAll("[role='button']")];
  const target = buttons.find((n) => {
    const t = (n.textContent ?? "").toLowerCase();
    return t.includes("gangnam") && t.includes("psy") && !t.includes("hardtekk") && !t.includes("soundcloud");
  }) ?? buttons.find((n) => (n.textContent ?? "").toLowerCase().includes("gangnam"));
  if (!target) return "(no result)";
  target.click();
  return (target.textContent ?? "").slice(0, 60);
});
console.log("clicked:", clicked);
await page.waitForTimeout(14000);
const state = await page.evaluate(() => window.__linerFanState ?? null);
console.log("fanState:", JSON.stringify(state)?.slice(0, 200));
console.log("network:", hits.slice(-8).join(" || ") || "(none)");
const notch = await page.evaluate(() => {
  const el = document.querySelector("div.absolute.top-1\\.5.left-1\\/2");
  return el ? el.textContent?.slice(0, 100) : "(no notch)";
});
console.log("center notch:", notch);
await browser.close();
