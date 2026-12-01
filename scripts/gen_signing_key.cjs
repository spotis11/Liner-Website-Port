#!/usr/bin/env node
// Generate an OpenSSH-format ed25519 keypair (ssh-keygen is not installed in
// this sandbox). Used for AS-VERIFIED git commit signing: the private key
// stays in .secrets (gitignored, 600), the public key gets registered on the
// GitHub account so signatures render "Verified".
const crypto = require("crypto");
const fs = require("fs");

const PRIV = "/home/z/my-project/.secrets/claude_signing_ed25519";
const PUB = PRIV + ".pub";
const COMMENT = "spotis11@Liner-Website-Port-commit-signing";

function sshString(buf) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(buf.length);
  return Buffer.concat([len, buf]);
}

const keyPair = crypto.generateKeyPairSync("ed25519");
const der = keyPair.privateKey.export({ type: "pkcs8", format: "der" });
// extract the 32-byte seed from the PKCS#8 DER (last 32 bytes of the key)
const seed32 = der.slice(-32);
// the REAL public key — wrapping the seed in an SPKI structure does not
// derive it; Ed25519 SPKI carries the actual public point
const rawPub = keyPair.publicKey
  .export({ type: "spki", format: "der" })
  .slice(-32);

const keyType = Buffer.from("ssh-ed25519");
const pubBlob = Buffer.concat([sshString(keyType), sshString(rawPub)]);

// ---- public key file (authorized_keys line) ----
fs.writeFileSync(PUB, `ssh-ed25519 ${pubBlob.toString("base64")} ${COMMENT}\n`);

// ---- private key file (openssh-key-v1 container) ----
const checkint = crypto.randomBytes(4);
const inner = Buffer.concat([
  checkint,
  checkint, // two equal checkints
  sshString(keyType),
  sshString(rawPub), // public key
  sshString(Buffer.concat([seed32, rawPub])), // private = seed || pub
  sshString(Buffer.from(COMMENT)),
]);
// pad to a multiple of 8 with 01 02 03 ...
const padLen = 8 - (inner.length % 8);
const padding = Buffer.from(Array.from({ length: padLen }, (_, i) => i + 1));
const secretSection = Buffer.concat([inner, padding]);

const privBuf = Buffer.concat([
  Buffer.from("openssh-key-v1", "ascii"),
  Buffer.from([0]),
  sshString(Buffer.from("none")), // cipher
  sshString(Buffer.from("none")), // kdf
  sshString(Buffer.alloc(0)), // kdf options
  (() => {
    const n = Buffer.alloc(4);
    n.writeUInt32BE(1);
    return n;
  })(),
  sshString(pubBlob),
  sshString(secretSection),
]);

const b64 = privBuf.toString("base64");
const wrapped = b64.match(/.{1,70}/g).join("\n");
fs.writeFileSync(
  PRIV,
  `-----BEGIN OPENSSH PRIVATE KEY-----\n${wrapped}\n-----END OPENSSH PRIVATE KEY-----\n`,
);
fs.chmodSync(PRIV, 0o600);
fs.chmodSync(PUB, 0o644);

// self-check: walk the OpenSSH container back (node's PEM decoder cannot read
// openssh-key-v1, so validate the structure manually), re-derive the public
// key from the seed and confirm the embedded public key matches
const parsed = (function verifyContainer() {
  const raw = Buffer.from(
    fs
      .readFileSync(PRIV, "utf8")
      .replace(/-----[A-Z ]+-----/g, "")
      .replace(/\s+/g, ""),
    "base64",
  );
  let off = 15; // "openssh-key-v1\0"
  const readString = () => {
    const len = raw.readUInt32BE(off);
    const buf = raw.slice(off + 4, off + 4 + len);
    off += 4 + len;
    return buf;
  };
  const cipher = readString();
  if (cipher.toString() !== "none") throw new Error("cipher must be none");
  readString(); // kdf
  readString(); // kdf options
  off += 4; // key count (1)
  const embeddedPub = readString(); // public key blob
  const secret = readString();
  // secret section: checkint x2, keytype, pub, priv(seed||pub), comment, pad
  let soff = 0;
  const sString = () => {
    const len = secret.readUInt32BE(soff);
    const buf = secret.slice(soff + 4, soff + 4 + len);
    soff += 4 + len;
    return buf;
  };
  const c1 = secret.readUInt32BE(soff);
  soff += 4;
  const c2 = secret.readUInt32BE(soff);
  soff += 4;
  if (c1 !== c2) throw new Error("checkint mismatch");
  sString(); // keytype
  const secPub = sString();
  const secPriv = sString();
  if (!secPub.equals(embeddedPub.slice(-32))) {
    throw new Error("public key mismatch between sections");
  }
  const seedBack = secPriv.slice(0, 32);
  const rePriv = crypto.createPrivateKey({
    key: Buffer.concat([
      Buffer.from("302e020100300506032b657004220420", "hex"),
      seedBack,
    ]),
    format: "der",
    type: "pkcs8",
  });
  const rePub = crypto
    .createPublicKey(rePriv)
    .export({ type: "spki", format: "der" })
    .slice(-32);
  if (!rePub.equals(rawPub)) throw new Error("seed does not derive the key");
  return {
    priv: crypto.createPrivateKey({
      key: Buffer.concat([
        Buffer.from("302e020100300506032b657004220420", "hex"),
        seedBack,
      ]),
      format: "der",
      type: "pkcs8",
    }),
  };
})();
const probe = Buffer.from("probe");
const sig = crypto.sign(null, probe, parsed.priv);
if (sig.length !== 64) throw new Error("self-check signature failed");
const ok = crypto.verify(null, probe, crypto.createPublicKey(parsed.priv), sig);
if (!ok) throw new Error("self-check verify failed");
console.log("ed25519 keypair generated OK; public key fingerprint:");
console.log(
  crypto
    .createHash("sha256")
    .update(pubBlob)
    .digest("base64"),
);
