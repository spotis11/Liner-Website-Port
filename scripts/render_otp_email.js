// Render the OTP email template (server TS) to inspectable HTML/text.
// Single-file transpile: emailTemplates.ts has no imports, so the root
// TypeScript compiler API handles it without a bundler.
const ts = require("/home/z/my-project/node_modules/typescript/lib/typescript.js");
const fs = require("fs");
const path = "/home/z/my-project/src/lib/emailTemplates.ts";
const js = ts.transpileModule(fs.readFileSync(path, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const mod = { exports: {} };
new Function("exports", "require", "module", "__filename", "__dirname", js)(
  mod.exports, require, mod, __filename, __dirname,
);
process.env.MAIL_PUBLIC_BASE_URL = "https://tryliner.fun";
process.env.MAIL_FROM = "Liner System <linersystem22@gmail.com>";
const tpl = mod.exports;
const login = tpl.renderOtpEmail({ code: "389582", kind: "login", minutes: 10 });
const reg = tpl.renderOtpEmail({ code: "724190", kind: "register", minutes: 10 });
fs.mkdirSync("/tmp/render", { recursive: true });
fs.writeFileSync("/tmp/render/otp-email-login.html", login.html);
fs.writeFileSync("/tmp/render/otp-email-register.html", reg.html);
console.log("login subject:", login.subject);
console.log("register subject:", reg.subject);
console.log("login from:", login.from);
console.log("--- login text ---");
console.log(login.text);
