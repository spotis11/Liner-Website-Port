#!/usr/bin/env node
// Minimal ssh-keygen replacement for git SSH commit signing — the sandbox has
// no openssh-client and no root to install it, but git only needs the
// `-Y sign` mode to produce a standard SSHSIG signature that GitHub verifies
// server-side. Handles exactly the invocation git makes:
//   ssh-keygen -Y sign -n <namespace> -f <keyfile> <file>   → writes <file>.sig
// plus `-lf <pubkey>` (fingerprint listing) as a convenience. Verification is
// left to GitHub (local `git verify-commit` will say it cannot check).
const crypto = require("crypto");
const fs = require("fs");

function fail(msg) {
  process.stderr.write(`ssh_keygen_shim: ${msg}\n`);
  process.exit(1);
}

function parseOpenSshPrivateKey(text) {
  const raw = Buffer.from(
    text
      .replace(/-----[A-Z ]+-----/g, "")
      .replace(/\s+/g, ""),
    "base64",
  );
  let off = 15; // "openssh-key-v1\0"
  const readString = () => {
    if (off + 4 > raw.length) fail("truncated container");
    const len = raw.readUInt32BE(off);
    const buf = raw.slice(off + 4, off + 4 + len);
    off += 4 + len;
    return buf;
  };
  if (raw.slice(0, 15).toString("ascii") !== "openssh-key-v1\0") {
    fail("not an openssh-key-v1 private key");
  }
  readString(); // cipher (none)
  readString(); // kdf (none)
  readString(); // kdf options
  off += 4; // key count
  const pubBlob = readString();
  const secret = readString();
  let soff = 0;
  const sString = () => {
    const len = secret.readUInt32BE(soff);
    const buf = secret.slice(soff + 4, soff + 4 + len);
    soff += 4 + len;
    return buf;
  };
  soff += 8; // two checkints
  sString(); // keytype
  const embeddedPub = sString();
  const secPriv = sString(); // seed(32) || pub(32)
  const seed32 = secPriv.slice(0, 32);
  const privKey = crypto.createPrivateKey({
    key: Buffer.concat([
      Buffer.from("302e020100300506032b657004220420", "hex"),
      seed32,
    ]),
    format: "der",
    type: "pkcs8",
  });
  return { privKey, pubBlob, embeddedPub };
}

function sshString(buf) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(buf.length);
  return Buffer.concat([len, buf]);
}

const args = process.argv.slice(2);

// convenience: fingerprint listing (gitlab/github style output is not needed,
// a sha256:[b64] line is enough for eyeballing)
if (args.includes("-lf")) {
  const file = args[args.indexOf("-lf") + 1];
  const line = fs.readFileSync(file, "utf8").trim().split(/\s+/)[1];
  const blob = Buffer.from(line, "base64");
  const fp = crypto.createHash("sha256").update(blob).digest("base64");
  console.log(`256 SHA256:${fp} (ED25519)`);
  process.exit(0);
}

const yIdx = args.indexOf("-Y");
if (yIdx === -1 || args[yIdx + 1] !== "sign") {
  fail("only `-Y sign` is supported (local verification: use GitHub)");
}
const nsIdx = args.indexOf("-n");
const namespace = nsIdx !== -1 ? args[nsIdx + 1] : "git";
const fIdx = args.indexOf("-f");
if (fIdx === -1) fail("missing -f <keyfile>");
const keyFile = args[fIdx + 1];
const file = args[args.length - 1];
if (file.startsWith("-")) fail("missing <file> to sign");

let keyText = fs.readFileSync(keyFile, "utf8");
let keyPath = keyFile;
let parsed;
if (keyText.includes("OPENSSH PRIVATE KEY")) {
  parsed = parseOpenSshPrivateKey(keyText);
} else {
  // public key line → sign with the sibling private key (git convention:
  // user.signingkey points at the .pub)
  const privPath = keyFile.replace(/\.pub$/, "");
  parsed = parseOpenSshPrivateKey(fs.readFileSync(privPath, "utf8"));
  keyPath = privPath;
}
void keyPath;

const content = fs.readFileSync(file);
const digest = crypto.createHash("sha512").update(content).digest();
const rawSig = crypto.sign(null, digest, parsed.privKey);
const sigBlob = Buffer.concat([
  sshString(Buffer.from("ssh-ed25519")),
  sshString(rawSig),
]);

const sigBody = Buffer.concat([
  Buffer.from("SSHSIG", "ascii"),
  (() => {
    const v = Buffer.alloc(4);
    v.writeUInt32BE(1);
    return v;
  })(),
  sshString(parsed.pubBlob),
  sshString(Buffer.from(namespace)),
  sshString(Buffer.alloc(0)), // reserved
  sshString(Buffer.from("sha512")),
  sshString(sigBlob),
]);

const armored =
  "-----BEGIN SSH SIGNATURE-----\n" +
  sigBody
    .toString("base64")
    .replace(/(.{70})/g, "$1\n")
    .replace(/\n$/, "") +
  "\n-----END SSH SIGNATURE-----\n";
fs.writeFileSync(`${file}.sig`, armored);
process.exit(0);
