import crypto from "node:crypto";

/**
 * TOTP (RFC 6238) for the Google Authenticator second factor.
 *
 * The account tab hands out an otpauth:// URI (QR + manual key); the user's
 * authenticator app derives 6-digit codes from the shared base32 secret, and
 * the server checks them here. SHA-1 / 6 digits / 30 s is the profile every
 * authenticator app supports without extra configuration.
 */

export const TOTP_PERIOD_SECONDS = 30;
export const TOTP_DIGITS = 6;

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(value: string): Buffer {
  const clean = value.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let carry = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = BASE32.indexOf(char);
    if (index < 0) continue;
    carry = (carry << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((carry >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** A fresh 160-bit secret, the size RFC 4226 recommends. */
export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

/** The time step ("counter") a code belongs to. */
export function totpStep(nowMs: number = Date.now()): number {
  return Math.floor(nowMs / (TOTP_PERIOD_SECONDS * 1000));
}

/** The 6-digit code for one step. */
export function totpCode(secret: string, step: number): string {
  const key = base32Decode(secret);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = crypto.createHmac("sha1", key).update(counter).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, "0");
}

/**
 * Check a user-entered code against the secret, tolerating one step of clock
 * drift either way. Returns the matched step (for replay protection) or null.
 */
export function verifyTotp(
  secret: string,
  code: string,
  nowMs: number = Date.now(),
): number | null {
  const clean = (code ?? "").replace(/\D/g, "");
  if (clean.length !== TOTP_DIGITS || !secret) return null;
  const step = totpStep(nowMs);
  for (const candidate of [step, step - 1, step + 1]) {
    if (candidate < 1) continue;
    const expected = totpCode(secret, candidate);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(clean))) {
      return candidate;
    }
  }
  return null;
}

/** The otpauth:// URI the QR code encodes (and the manual key fallback). */
export function totpUri(secret: string, accountLabel: string): string {
  const issuer = "Liner";
  const label = `${issuer}:${accountLabel}`;
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: "SHA1",
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_SECONDS),
  });
  return `otpauth://totp/${encodeURIComponent(label)}?${params.toString()}`;
}
