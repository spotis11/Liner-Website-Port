import crypto from "node:crypto";
import { db, ensureDbReady } from "@/lib/db";

/**
 * Sealed, short-lived state for the Google Authenticator sign-in gate.
 *
 * Emailed one-time codes were removed by owner order: the only 2FA path now
 * is the authenticator app. The vault below keeps its AES-256-GCM key in
 * SystemKey (or an env secret) so a sealed challenge survives a redeploy,
 * and the factor itself lives in the TotpFactor table, shared by every
 * device and every sign-in method.
 */

let cachedKey: Buffer | null = null;

async function vaultKey(): Promise<Buffer> {
  if (cachedKey) return cachedKey;
  await ensureDbReady();
  const envKey = process.env.OTP_VAULT_SECRET || process.env.ADMIN_GATE_SECRET;
  if (envKey && envKey.trim().length >= 8) {
    cachedKey = crypto.createHash("sha256").update(envKey.trim()).digest();
    return cachedKey;
  }
  const row = await db.systemKey.findUnique({ where: { key: "otp_vault_key" } });
  if (row) {
    cachedKey = Buffer.from(row.value, "hex");
    return cachedKey;
  }
  const fresh = crypto.randomBytes(32);
  try {
    await db.systemKey.create({
      data: { key: "otp_vault_key", value: fresh.toString("hex") },
    });
  } catch {
    const winner = await db.systemKey.findUnique({
      where: { key: "otp_vault_key" },
    });
    if (winner) {
      cachedKey = Buffer.from(winner.value, "hex");
      return cachedKey;
    }
  }
  cachedKey = fresh;
  return cachedKey;
}

function sealPayload(plaintext: string, key: Buffer): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return [
    iv.toString("hex"),
    cipher.getAuthTag().toString("hex"),
    enc.toString("base64"),
  ].join(".");
}

function openPayload(sealed: string, key: Buffer): string | null {
  try {
    const [ivHex, tagHex, dataB64] = sealed.split(".");
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(ivHex, "hex"),
    );
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    return Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}

export async function sealVaultPayload(plaintext: string): Promise<string> {
  return sealPayload(plaintext, await vaultKey());
}

export async function openVaultPayload(sealed: string): Promise<string | null> {
  return openPayload(sealed, await vaultKey());
}

/** Best-effort email from a login body, used only to label the TOTP challenge. */
export function emailFromAuthBody(bodyBytes: ArrayBuffer | null): string | null {
  try {
    if (!bodyBytes) return null;
    const text = Buffer.from(bodyBytes).toString("utf8");
    const body = JSON.parse(text) as Record<string, unknown>;
    for (const key of ["email", "emailAddress", "identifier"]) {
      const value = body?.[key];
      if (typeof value === "string" && value.trim()) {
        return value.trim().toLowerCase();
      }
    }
  } catch {
    // form-encoded or unreadable bodies simply have no label
  }
  return null;
}

/** GitHub-style masked address, used only for the "sent to" label in the UI. */
export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!domain) return "***";
  if (local.length <= 2) return `${local[0] ?? "*"}***@${domain}`;
  const keep = local.length <= 3 ? 2 : 1;
  const stars = "*".repeat(Math.max(local.length - keep - 1, 3));
  return `${local.slice(0, keep)}${stars}${local.slice(-1)}@${domain}`;
}
