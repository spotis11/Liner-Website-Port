// Prints the newest ChangelogRelease from the liner-app changelog data file
// as a single line of JSON, for the deploy script's Discord embed. The source
// is TypeScript, so transpile it in memory with liner-app's own typescript
// package and evaluate — no build step, no duplication of the changelog.
const fs = require("fs");
const Module = require("module");
const path = require("path");

// repo root = the directory this script lives in (scripts/) + one up — the
// build works from any checkout, not only the original absolute path
const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "liner-app/src/features/changelog/data/changelog.ts");

// liner-app carries its own typescript when its deps are installed; a fresh
// checkout (or a wiped node_modules) still has the repo-root copy
function loadTs() {
  for (const dir of ["liner-app/node_modules", "node_modules"]) {
    try {
      return require(path.join(ROOT, dir, "typescript"));
    } catch {
      /* try the next location */
    }
  }
  return require("typescript");
}
const ts = loadTs();
const source = fs.readFileSync(SRC, "utf8");
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

const m = new Module("changelog");
m._compile(js, "changelog.cjs");
const releases = m.exports && m.exports.CHANGELOG;
const latest = Array.isArray(releases) && releases[0];
if (!latest) {
  process.exit(1);
}
process.stdout.write(JSON.stringify(latest));
