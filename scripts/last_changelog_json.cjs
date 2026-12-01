// Prints the newest ChangelogRelease from the liner-app changelog data file
// as a single line of JSON, for the deploy script's Discord embed. The source
// is TypeScript, so transpile it in memory with liner-app's own typescript
// package and evaluate — no build step, no duplication of the changelog.
const fs = require("fs");
const Module = require("module");

const SRC = "/home/z/my-project/liner-app/src/features/changelog/data/changelog.ts";
const TS = "/home/z/my-project/liner-app/node_modules/typescript";

const ts = require(TS);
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
