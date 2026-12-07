#!/usr/bin/env node
// Verify profile views (local by id + upstream by uuid) and the R2 stream.
import crypto from "node:crypto";

const BASE = "http://127.0.0.1:3000";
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
  const txt = ct.includes("application/json") ? JSON.stringify(await r.json()).slice(0, 150) : (await r.text()).slice(0, 80).replace(/\s+/g, " ");
  console.log(`${label} -> ${r.status} | ${txt}`);
};

const g = await fetch(`${BASE}/api/auth/guest`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
const gd = await g.json();
const at = gd.accessToken;
console.log("guest:", g.status, "| id:", gd.user?.id);

const atHeaders = (m, p, b) => ({
  "content-type": "application/json", accept: "application/json", "user-agent": UA,
  "x-client-version": "1.0.4-desktop", "x-platform": "web",
  authorization: `Bearer ${at}`, ...sign(m, p, b),
});

await show("profile by own id (local)", await fetch(`${BASE}/v1/profiles/${gd.user.id}`, { headers: atHeaders("GET", `/v1/profiles/${gd.user.id}`) }));
await show("profile upstream uuid (service)", await fetch(`${BASE}/v1/profiles/c0bcf81e-4f0e-4ddb-a9f7-04e47fc0fbb5`, { headers: atHeaders("GET", "/v1/profiles/c0bcf81e-4f0e-4ddb-a9f7-04e47fc0fbb5") }));

// R2 stream direct + via media proxy
const pb = await fetch(`${BASE}/v1/tracks/jOLT6ukrQSg/playback`, { method: "POST", headers: atHeaders("POST", "/v1/tracks/jOLT6ukrQSg/playback", JSON.stringify({ quality: "high" })), body: JSON.stringify({ quality: "high" }) });
const pd = await pb.json();
if (pd.url) {
  const direct = await fetch(pd.url, { method: "GET", headers: { Range: "bytes=0-1023" } });
  console.log("R2 direct stream ->", direct.status, "|", direct.headers.get("content-type"));
  const proxied = await fetch(`${BASE}/api/media?u=${encodeURIComponent(pd.url)}`, { headers: { Range: "bytes=0-1023" } });
  console.log("R2 via /api/media ->", proxied.status, "|", proxied.headers.get("content-type"));
} else {
  console.log("playback had no url:", JSON.stringify(pd).slice(0, 150));
}
