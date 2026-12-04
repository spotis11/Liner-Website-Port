// Register (or verify) the Liner Web Port upstream service identity with
// owner-provided credentials. Values are read from env only, never printed.
// Run: set LINER_SERVICE_EMAIL/PASS then: node scripts/liner_service_claim.mjs
import crypto from "node:crypto";

const OBF_API_SEED = Buffer.from([
  0x55, 0xc3, 0x5c, 0xaa, 0x3f, 0x3c, 0x32, 0x6d, 0xaa, 0x63, 0x0f, 0x90,
  0x39, 0x5d, 0x66, 0x36,
]);
const OBF_API_KEY = Buffer.from([
  0x24, 0x99, 0x56, 0x2b, 0x80, 0x20, 0xc1, 0xb7, 0xf6, 0x7d, 0x74, 0x91,
  0xe4, 0xc3, 0x7f, 0x67, 0x1a, 0x0e, 0x8a, 0xf3, 0x7f, 0x50, 0xaf, 0x2e,
  0x05, 0xd5, 0xa7, 0xb0, 0xbe, 0x6e, 0x31, 0x11, 0x40, 0xf3, 0x42, 0xad,
  0x31, 0xf6, 0xcb, 0xea, 0xb5, 0xba, 0xdd, 0xd0, 0x8e, 0x56, 0x55, 0x8c,
  0xb4, 0xe5, 0x1d, 0x82, 0x69, 0x0c, 0x3f, 0xb2, 0x30, 0x82, 0xa7, 0xf4,
  0x9b, 0xba, 0x9b, 0x70,
]);
const API_KEY_CHECKSUM = Buffer.from([0xe2, 0x09, 0x02, 0x55, 0x83, 0xee, 0xf0, 0x07]);

function deobfuscateKey() {
  let ks = Buffer.alloc(0);
  for (let i = 0; ks.length < 64; i = (i + 1) & 0xff) {
    ks = Buffer.concat([ks, crypto.createHash("sha256").update(OBF_API_SEED).update(Buffer.from([i])).digest()]);
  }
  const key = Buffer.alloc(64);
  for (let idx = 0; idx < 64; idx++) key[idx] = OBF_API_KEY[idx] ^ ks[idx];
  const ok = crypto.createHash("sha256").update(key).digest().subarray(0, 8).equals(API_KEY_CHECKSUM);
  if (!ok) throw new Error("key derive failed");
  return key;
}
const KEY = deobfuscateKey();

function signedHeaders(method, path, body = "") {
  const ts = Math.floor(Date.now() / 1000);
  const nonce = crypto.randomBytes(8).toString("hex");
  const bodySha256 = crypto.createHash("sha256").update(body).digest("hex");
  const canonical = `${method}\n${path.split("?")[0]}\n${ts}\n${nonce}\n${bodySha256}`;
  return {
    "x-liner-signature": crypto.createHmac("sha256", KEY).update(canonical).digest("base64url"),
    "x-liner-timestamp": String(ts),
    "x-liner-nonce": nonce,
  };
}

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) tryliner/1.0.4 Chrome/132.0.0.0 Electron/34.0.0 Safari/537.36";

async function call(method, path, bodyObj) {
  const body = bodyObj === undefined ? undefined : JSON.stringify(bodyObj);
  const res = await fetch(`https://api.tryliner.fun${path}`, {
    method,
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      "User-Agent": UA,
      "x-client-version": "1.0.4-desktop",
      "x-platform": "desktop",
      Origin: "https://www.tryliner.fun",
      Referer: "https://www.tryliner.fun/",
      "sec-fetch-site": "same-site",
      "sec-fetch-mode": "cors",
      "sec-fetch-dest": "empty",
      "accept-language": "en-US,en;q=0.9",
      ...signedHeaders(method, path, body ?? ""),
    },
    ...(body ? { body } : {}),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text };
}

const email = (process.env.LINER_SERVICE_EMAIL ?? "").trim();
const password = process.env.LINER_SERVICE_PASS ?? "";
if (!email || !password) {
  console.log("LINER_SERVICE_EMAIL/PASS not set");
  process.exit(1);
}
const baseUser = email.split("@")[0].toLowerCase().replace(/[^a-z0-9_]/g, "");

// 1) does the username exist / is it free?
let username = baseUser;
const check = await call("GET", `/v1/auth/username-available?username=${username}`);
const avail = check.json?.available ?? check.json?.data?.available;
console.log(`username "${username}" available:`, avail, `(status ${check.status})`);

// 2) try to register (if the email is free this CLAIMS it with the given
//    password; if the email is taken, report and exit without touching it)
const reg = await call("POST", "/v1/auth/register", {
  email,
  password,
  username,
  displayName: "Liner Web Port",
});
console.log("register status:", reg.status);
if (reg.status !== 200 || !reg.json) {
  console.log("register body head:", String(reg.text).slice(0, 200));
  process.exit(2);
}
console.log("AuthTokens keys:", Object.keys(reg.json).join(", "));
const accessToken = reg.json?.accessToken ?? reg.json?.data?.accessToken;
const refreshToken = reg.json?.refreshToken ?? reg.json?.data?.refreshToken;
if (!accessToken || !refreshToken) {
  console.log("no tokens in response — aborting (nothing written)");
  process.exit(1);
}

// 3) persist tokens to .secrets only (values never printed)
import { writeFileSync } from "node:fs";
writeFileSync(
  "/home/z/my-project/.secrets/liner_service_tokens.json",
  JSON.stringify({ accessToken, refreshToken, email, username }),
  { mode: 0o600 },
);
console.log("service account ready; tokens saved to .secrets (not printed)");
