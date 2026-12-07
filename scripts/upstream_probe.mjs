#!/usr/bin/env node
// Probe api.tryliner.fun with the service identity creds stored in .secrets.
// Verifies: (1) direct login works, (2) which authed surfaces answer with the
// resulting bearer (edge/key, me, radio, playback). Values are never printed.
import crypto from "node:crypto";
import fs from "node:fs";

const UPSTREAM = "https://api.tryliner.fun";
const CLIENT_VERSION = "1.0.4-desktop";
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) liner-desktop/0.2.12 Chrome/134.0.0.0 Electron/44.0.0 Safari/537.36";

const OBF_API_SEED = Uint8Array.from([0x55,0xc3,0x5c,0xaa,0x3f,0x3c,0x32,0x6d,0xaa,0x63,0x0f,0x90,0x39,0x5d,0x66,0x36]);
const OBF_API_KEY = Uint8Array.from([0x24,0x99,0x56,0x2b,0x80,0x20,0xc1,0xb7,0xf6,0x7d,0x74,0x91,0xe4,0xc3,0x7f,0x67,0x1a,0x0e,0x8a,0xf3,0x7f,0x50,0xaf,0x2e,0x05,0xd5,0xa7,0xb0,0xbe,0x6e,0x31,0x11,0x40,0xf3,0x42,0xad,0x31,0xf6,0xcb,0xea,0xb5,0xba,0xdd,0xd0,0x8e,0x56,0x55,0x8c,0xb4,0xe5,0x1d,0x82,0x69,0x0c,0x3f,0xb2,0x30,0x82,0xa7,0xf4,0x9b,0xba,0x9b,0x70]);
const API_KEY_CHECKSUM = Uint8Array.from([0xe2,0x09,0x02,0x55,0x83,0xee,0xf0,0x07]);

function deriveKey() {
  const blocks = [];
  const seed = Buffer.from(OBF_API_SEED);
  let ks = Buffer.alloc(0);
  for (let i = 0; ks.length < 64; i = (i + 1) & 0xff) {
    ks = Buffer.concat([ks, crypto.createHash("sha256").update(Buffer.concat([seed, Buffer.of(i)])).digest()]);
  }
  const key = Buffer.alloc(64);
  for (let idx = 0; idx < 64; idx++) key[idx] = OBF_API_KEY[idx] ^ ks[idx];
  const digest = crypto.createHash("sha256").update(key).digest();
  if (!digest.subarray(0, 8).equals(Buffer.from(API_KEY_CHECKSUM))) throw new Error("key derivation failed");
  return key;
}
const b64u = (b) => b.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function sign(method, path, body) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = b64u(crypto.randomBytes(8));
  const bodySha = crypto.createHash("sha256").update(body ?? "", "utf8").digest("hex");
  const canonical = `${method.toUpperCase()}\n${path.split("?")[0]}\n${timestamp}\n${nonce}\n${bodySha}`;
  return {
    "x-liner-signature": b64u(crypto.createHmac("sha256", deriveKey()).update(canonical).digest()),
    "x-liner-timestamp": timestamp,
    "x-liner-nonce": nonce,
  };
}

const email = fs.readFileSync("/home/z/my-project/.secrets/liner_service_email", "utf8").trim();
const pass = fs.readFileSync("/home/z/my-project/.secrets/liner_service_pass", "utf8").trim();

const loginBody = JSON.stringify({ email, password: pass });
const lh = sign("POST", "/v1/auth/login", loginBody);
const res = await fetch(`${UPSTREAM}/v1/auth/login`, {
  method: "POST",
  headers: {
    "content-type": "application/json",
    accept: "application/json",
    "user-agent": UA,
    "x-client-version": CLIENT_VERSION,
    "x-platform": "web",
    ...lh,
  },
  body: loginBody,
  redirect: "manual",
});
console.log("login status:", res.status, "ct:", res.headers.get("content-type"));
if (!res.ok) {
  console.log("login body (first 300B):", (await res.text()).slice(0, 300).replace(/\s+/g, " "));
  process.exit(1);
}
const data = await res.json();
const token = data.accessToken ?? data.user?.accessToken;
console.log("login ok, keys:", Object.keys(data).join(","), "token?", Boolean(token));
if (!token) process.exit(1);

const authed = (method, path, body) => {
  const payload = body ? JSON.stringify(body) : null;
  const headers = {
    accept: "application/json",
    "user-agent": UA,
    "x-client-version": CLIENT_VERSION,
    "x-platform": "web",
    authorization: `Bearer ${token}`,
    ...sign(method, path, payload),
  };
  return fetch(`${UPSTREAM}${path}`, {
    method,
    headers,
    body: payload,
    redirect: "manual",
  });
};

for (const [m, p, b] of [
  ["GET", "/v1/me", null],
  ["GET", "/v1/edge/key", null],
  ["POST", "/v1/tracks/jOLT6ukrQSg/playback", { quality: "high" }],
  ["POST", "/v1/me/radio/jOLT6ukrQSg", { seedTrackId: "jOLT6ukrQSg" }],
]) {
  try {
    const r = await authed(m, p, b);
    const ct = r.headers.get("content-type") ?? "";
    const txt = ct.includes("application/json") ? JSON.stringify(await r.json()).slice(0, 200) : (await r.text()).slice(0, 120).replace(/\s+/g, " ");
    console.log(`${m} ${p} -> ${r.status} ct=${ct.split(";")[0]} | ${txt}`);
  } catch (e) {
    console.log(`${m} ${p} -> ERROR ${e.message}`);
  }
}
