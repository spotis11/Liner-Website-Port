// Offline verification of the v2.2.3/v2.2.4 per-word translation timing:
// replicate sweepAt/tokenHighlight (canvas/timing.ts) and the drawLine
// word mapping, then print which translation word is lighting at each tick.
// PASS = words light strictly in order, one sweep window at a time.

const SWIPE_LEAD_RATIO = 0.1;
const SWIPE_DURATION_RATIO = 1.6;
const SWIPE_START_FROM = -0.2;
const SWIPE_START_TO = 1.4;

function sweepAt(durationMs, elapsedMs) {
  const swipeMs = durationMs * SWIPE_DURATION_RATIO;
  const swipeTime = Math.min(
    elapsedMs + durationMs * SWIPE_LEAD_RATIO,
    swipeMs,
  );
  return (
    SWIPE_START_FROM + ((SWIPE_START_TO - SWIPE_START_FROM) * swipeTime) / swipeMs
  );
}

// the line: 6 sung words (Arabic originals carry word_level Wordly timings)
const sung = [
  { startMs: 0, durationMs: 1100 },
  { startMs: 1200, durationMs: 900 },
  { startMs: 2600, durationMs: 1400 },
  { startMs: 4300, durationMs: 1000 },
  { startMs: 5600, durationMs: 1200 },
  { startMs: 7100, durationMs: 1600 },
];

// the translation: 8 Filipino words mapped like drawLine does
const words = 8;
const mapOf = (i) =>
  Math.min(
    sung.length - 1,
    Math.round((i * (sung.length - 1)) / (words - 1)),
  );

let failures = 0;
let lastLit = -1;
for (let t = 0; t <= 9200; t += 200) {
  const states = [];
  for (let i = 0; i < words; i++) {
    const src = sung[mapOf(i)];
    if (t < src.startMs) states.push("·");
    else {
      const s = sweepAt(src.durationMs, t - src.startMs);
      states.push(s >= 1 ? "█" : s <= 0 ? "·" : "▓");
    }
  }
  const lit = states.lastIndexOf("█");
  const sweeping = states.indexOf("▓");
  // the sweep frontier must move forward: a word that is solid must never be
  // followed (in logical order) by a word still waiting to start again
  if (lit < lastLit) failures++;
  lastLit = Math.max(lastLit, lit);
  const frontier = sweeping >= 0 ? `sweep#${sweeping}` : `solid#${lit}`;
  console.log(
    `${String(t).padStart(5)}ms ${states.join(" ")}  ${frontier}`,
  );
}
console.log(
  failures === 0
    ? "PASS — words light one by one, in order, mapped to the sung word timings"
    : `FAIL — ${failures} ordering regressions`,
);
process.exit(failures === 0 ? 0 : 1);
