const fs = require("fs");
const Module = require("module");
const ts = require("typescript");
const OUT = "/tmp/tt";
fs.mkdirSync(OUT, { recursive: true });
function compile(path, name) {
  const js = ts.transpileModule(fs.readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  fs.writeFileSync(`${OUT}/${name}`, js);
}
compile("/home/z/my-project/src/lib/hanPinyin.ts", "hanPinyin.js");
compile("/home/z/my-project/src/lib/transliterate.ts", "transliterate.js");
const { transliterateLine, isMostlyLatin } = require(`${OUT}/transliterate.js`);
const cases = [
  "Мне нравится эта песня",
  "Привет, как дела?",
  "한글과 한국어 노래",
  "안녕하세요",
  "これはすてきな歌です",
  "カタカナテスト",
  "ドライブしよう",
  "这是一首好听的歌曲",
  "我爱你",
  "أحبك فوق كل الأرض",
  "مرحبا بك",
  "Київ — красиве місто",
  "Српски језик",
  " Καλημέρα κόσμε",
];
for (const c of cases) {
  const out = transliterateLine(c);
  console.log(isMostlyLatin(out) ? "OK " : "BAD", c, "=>", out);
}
