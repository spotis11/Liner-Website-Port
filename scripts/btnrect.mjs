import { chromium } from "playwright";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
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
await page.waitForTimeout(4000);
const r = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button[aria-label="Liner Sync"]')];
  return btns.map((btn) => {
    const content = btn.parentElement;
    const rules = [];
    for (const sheet of document.styleSheets) {
      let list;
      try { list = sheet.cssRules; } catch { continue; }
      for (const r of list) {
        if (!r.selectorText || !r.style) continue;
        if (!/display/.test(r.cssText)) continue;
        try {
          if (content.matches(r.selectorText)) {
            rules.push(r.cssText.slice(0, 200));
          }
        } catch {}
      }
    }
    return {
      inlineStyle: content.getAttribute('style'),
      attrHidden: content.hasAttribute('hidden'),
      displayRules: rules,
    };
  });
});
console.log(JSON.stringify(r, null, 1).slice(0, 1200));
await browser.close();
