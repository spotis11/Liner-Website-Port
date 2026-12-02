// Fan-layer injection test against the REAL fullscreen notch markup —
// real compiled class strings (FullscreenPlayer + Notch incl. the two
// invisible aria-hidden glass layers that broke the previous detector).
//
// Page A: notch with provider/genius/offset/report groups + the app's OWN
//         AI button in the top-right corner notch → fan AI corner must stay
//         out (the app button wins), Styles chip must land beside Genius.
// Page B: same notch, NO app AI button → the fan AI corner pill must inject
//         into the fullscreen root.
import { chromium } from "playwright";
import http from "http";
import { readFileSync } from "fs";

const INDEX = readFileSync("/home/z/my-project/public/liner/index.html", "utf8");
const FAN = "/home/z/my-project/public/liner/" + (INDEX.match(/fan-features-[a-z0-9]+\.js/)?.[0] ?? "");
if (!FAN.includes("fan-features")) throw new Error("fan bundle not found in index.html");
console.log("testing fan bundle:", FAN.split("/").pop());

// minimal utilities so the REAL class strings also lay out correctly here
const CSS = `
body{margin:0;background:#111;color:#fff;font-family:system-ui}
#root{position:relative;width:900px;height:600px;background:#2a1a12}
.absolute{position:absolute}.relative{position:relative}.flex{display:flex}
.inline-flex{display:inline-flex}.items-center{align-items:center}
.top-1\\.5{top:6px}.top-0{top:0}.left-0{left:0}.left-1\\.5{left:6px}
.left-1\\/2{left:50%}.-translate-x-1\\/2{transform:translateX(-50%)}
.justify-center{justify-content:center}.pointer-events-none{pointer-events:none}
.pointer-events-auto{pointer-events:auto}.z-30{z-index:30}.select-none{user-select:none}
button{background:transparent;border:0;color:#fff;font:500 12px system-ui;padding:0 8px;height:26px;cursor:pointer}
`;

const GLASS = '<div aria-hidden="true" class="pointer-events-none absolute top-0 left-0" style="backdrop-filter:blur(2px);width:416px;height:38px"></div>';
const BG = '<div aria-hidden="true" class="pointer-events-none absolute top-0 left-0" style="background:rgba(0,0,0,.35);width:416px;height:38px"></div>';
const DIV = '<div aria-hidden="true" class="w-[1px] h-[14px] bg-white/15 mx-[1px]" style="width:1px;height:14px"></div>';

const notch = (withAppAi) => `
<div id="root">
  <div class="absolute top-1.5 left-1/2 z-30 flex -translate-x-1/2 justify-center pointer-events-none">
    <div><!-- motion.div -->
      <div class="relative pointer-events-auto" style="width:400px;height:30px">
        ${GLASS}
        ${BG}
        <div data-real-content class="absolute top-0 flex items-center gap-[2px] px-[4px]" style="height:26px;left:8px">
          <div class="relative inline-flex items-center gap-[2px] select-none" style="height:26px">
            <button type="button">Unison Stored</button>
          </div>
          ${DIV}
          <div class="flex"><button type="button" aria-label="Search on Genius">Genius</button></div>
          ${DIV}
          <div class="relative inline-flex items-center" style="height:26px">
            <button type="button" aria-label="Decrease offset">−</button><span>0.5s</span><button type="button" aria-label="Increase offset">+</button>
          </div>
          ${DIV}
          <div class="flex"><button type="button" aria-label="Report lyrics">⚠</button></div>
        </div>
      </div>
    </div>
  </div>
  ${withAppAi ? `
  <div class="absolute top-1.5 right-1.5 z-30">
    <div class="relative pointer-events-auto" style="width:90px;height:30px">
      ${GLASS}
      ${BG}
      <div class="absolute top-0 flex items-center gap-[2px]" style="height:26px;right:2px">
        <div class="relative inline-flex pointer-events-auto select-none">
          <button type="button" aria-pressed="false" aria-label="AI Translate: Liner → EN">AI</button>
        </div>
      </div>
    </div>
  </div>` : ""}
</div>`;

const pageHtml = (withAppAi) =>
  `<!doctype html><html><head><style>${CSS}</style></head><body>${notch(withAppAi)}<script src="/${FAN.split("/").pop()}"></script></body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/" + FAN.split("/").pop()) {
    res.writeHead(200, { "content-type": "text/javascript" });
    res.end(readFileSync(FAN));
    return;
  }
  res.writeHead(200, { "content-type": "text/html" });
  res.end(pageHtml(url.pathname !== "/b"));
});
await new Promise((r) => server.listen(8989, "127.0.0.1", r));

const browser = await chromium.launch();
const fails = [];
const check = (name, cond, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? " — " + extra : ""}`);
  if (!cond) fails.push(name);
};

for (const variant of ["a", "b"]) {
  const p = await browser.newPage();
  p.on("pageerror", (e) => console.log(`[pageerror ${variant}]`, String(e).slice(0, 200)));
  await p.goto(`http://127.0.0.1:8989/${variant}`, { waitUntil: "load" });
  await p.waitForTimeout(1200);
  const r = await p.evaluate(() => {
    const content = document.querySelector("[data-real-content]");
    const chip = document.querySelector('[data-liner-fan="styles"]');
    const corner = document.querySelector('[data-liner-fan="ai-corner"]');
    const kids = content ? [...content.children] : [];
    const geniusIdx = kids.findIndex((k) => k.querySelector?.('button[aria-label="Search on Genius"]'));
    const chipIdx = kids.findIndex((k) => k.getAttribute?.("data-liner-fan") === "styles");
    const dividerBetween = kids[geniusIdx + 1]?.classList?.contains("lf-notch-div") ?? false;
    const cornerInRoot = corner ? corner.parentElement?.id === "root" : false;
    return {
      chipInContent: !!chip && chip.parentElement === content,
      chipRightAfterGenius: geniusIdx >= 0 && chipIdx === geniusIdx + 2 && dividerBetween,
      chipLabel: chip?.textContent ?? "",
      cornerPresent: !!corner,
      cornerInRoot,
    };
  });
  console.log(`--- variant ${variant === "a" ? "A (app AI button present)" : "B (no app AI button)"} ---`);
  check("styles chip inside the real content row", r.chipInContent);
  check("styles chip directly after the Genius group (divider between)", r.chipRightAfterGenius, `label="${r.chipLabel}"`);
  if (variant === "a") check("fan AI corner vetoed — app button wins", !r.cornerPresent);
  if (variant === "b") {
    check("fan AI corner injected when the app button is missing", r.cornerPresent);
    check("fan AI corner anchored to the fullscreen root", r.cornerInRoot);
  }
  await p.close();
}
await browser.close();
server.close();
if (fails.length) { console.log("FAILED:", fails.join("; ")); process.exit(1); }
console.log("ALL FAN NOTCH TESTS PASSED");
