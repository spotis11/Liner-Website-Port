#!/usr/bin/env node
// LIVE verification of the running.sh deployment: shell version, guest
// session, service-identity surfaces (edge/key, radio, playback), oauth start.
import crypto from "node:crypto";

const BASE = "https://liner-web-liner-bot-f3eq.running.sh";
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) liner-desktop/0.2.12 Chrome/134.0.0.0 Electron/44.0.0 Safari/537.36";
const OBF_API_SEED = Uint8Array.from([0x55,0xc3,0x5c,0xaa,0x3f,0x3c,0x32,0x6d,0xaa,0x63,0x0f,0x90,0x39,0x5d,0x66,0x36]);
const OBF_API_KEY = Uint8Array.from([0x24,0x99,0x56,0x2b,0x80,0x20,0xc1,0xb7,0xf6,0x7d,0x74,0x91,0xe4,0xc3,0x7f,0x67,0x1a,0x0e,0x8a,0xf3,0x7f,0x50,0xaf,0x2e,0x05,0xd5,0xa7,0xb0,0xbe,0x6e,0x31,0x11,0x40,0xf3,0x42,0xad,0x31,0xf6,0xcb,0xea,0xb5,0xba,0xdd,0xd0,0x8e,0x56,0x55,0x8c,0xb4,0xe5,0x1d,0x82,0x69,0x0c,0x3f,0xb2,0x30,0x82,0xa7,0xf4,0x9b,0xba,0x9b,0x70]);
const API_KEY_CHECKSUM = Uint8Array.from([0xe2,0x09,0x02,0x55,0x83,0xee,0xf0,0x07]);
function deriveKey() {
  const seed = Buffer.from(OBF_API_SEED);
  let ks = Buffer.alloc(0);
  for (let i = 0; ks.length < 64; i = (i + 1) & 0xff) {
    ks = Buffer.concat([ks, crypto.createHash("sha256").update(Buffer.concat([seed, Buffer.of(i)])).digest()]);
  }
  const key = Buffer.alloc(64);
  for (let idx = 0; idx < 64; idx++) key[idx] = OBF_API_KEY[idx] ^ ks[idx];
  if (!crypto.createHash("sha256").update(key).digest().subarray(0, 8).equals(Buffer.from(API_KEY_CHECKSUM))) throw new Error("key derivation failed");
  return key;
}
const b64u = (b) => b.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function sign(method, path, body) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = b64u(crypto.randomBytes(8));
  const bodySha = crypto.createHash("sha256").update(body ?? "", "utf8").digest("hex");
  const canonical = `${method.toUpperCase()}\n${path.split("?")[0]}\n${timestamp}\n${nonce}\n${bodySha}`;
  return { "x-liner-signature": b64u(crypto.createHmac("sha256", deriveKey()).update(canonical).digest()), "x-liner-timestamp": timestamp, "x-liner-nonce": nonce };
}
const show = async (label, r) => {
  const ct = r.headers.get("content-type") ?? "";
  const txt = ct.includes("application/json") ? JSON.stringify(await r.json()).slice(0, 130) : (await r.text()).slice(0, 80).replace(/\s+/g, " ");
  console.log(`${label} -> ${r.status} | ${txt}`);
};

// shell version
const shell = await fetch(`${BASE}/liner/`, { redirect: "follow" });
const html = await shell.text();
const upd = html.match(/updater-[a-z0-9]+\.js/)?.[0];
console.log("shell:", shell.status, "| updater:", upd);
const version = await fetch(`${BASE}/liner/version.json`).then((r) => r.json());
console.log("version.json:", version.version, "build", version.build);
const cl = await fetch(`${BASE}/liner/fan/changelog.json`).then((r) => r.json());
console.log("changelog top:", cl[0]?.version, "-", cl[0]?.title);

// oauth start via live relay
{
  const body = JSON.stringify({ secretHash: crypto.createHash("sha256").update("live-probe-1").digest("hex") });
  const path = "/v1/auth/oauth/google";
  await show("live oauth/google", await fetch(`${BASE}${path}`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json", "user-agent": UA, "x-client-version": "1.0.4-desktop", "x-platform": "web", ...sign("POST", path, body) }, body }));
}

// guest session + the fixed surfaces
const g = await fetch(`${BASE}/api/auth/guest`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
const gd = await g.json();
const at = gd.accessToken;
console.log("guest:", g.status, "| user:", gd.user?.username);
const ah = (m, p, b) => ({ "content-type": "application/json", accept: "application/json", "user-agent": UA, "x-client-version": "1.0.4-desktop", "x-platform": "web", authorization: `Bearer ${at}`, ...sign(m, p, b) });
await show("live edge/key", await fetch(`${BASE}/v1/edge/key`, { headers: ah("GET", "/v1/edge/key") }));
await show("live radio", await fetch(`${BASE}/v1/me/radio/jOLT6ukrQSg?k=19`, { headers: ah("GET", "/v1/me/radio/jOLT6ukrQSg?k=19") }));
const pb = await fetch(`${BASE}/v1/tracks/jOLT6ukrQSg/playback`, { method: "POST", headers: ah("POST", "/v1/tracks/jOLT6ukrQSg/playback", JSON.stringify({ quality: "high" })), body: JSON.stringify({ quality: "high" }) });
const pd = await pb.json().catch(() => ({}));
console.log("live playback ->", pb.status, "| source:", pd.source ?? "?", "| url?", Boolean(pd.url));
if (pd.url) {
  const proxied = await fetch(`${BASE}/api/media?u=${encodeURIComponent(pd.url)}`, { headers: { Range: "bytes=0-1023" } });
  console.log("live media proxy ->", proxied.status, "|", proxied.headers.get("content-type"));
}
await show("live profile own id", await fetch(`${BASE}/v1/profiles/${gd.user.id}`, { headers: ah("GET", `/v1/profiles/${gd.user.id}`) }));
