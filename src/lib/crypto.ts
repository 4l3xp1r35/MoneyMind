import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

const ALGORITHM = "aes-256-gcm";

function deriveKey(secret: string): Buffer {
  return createHash("sha256").update(secret).digest();
}

/**
 * Key used to encrypt platform API keys.
 * ENCRYPTION_KEY is preferred so rotating NEXTAUTH_SECRET (sessions) doesn't break
 * stored keys. Falls back to NEXTAUTH_SECRET for existing installs.
 */
function getKey(): Buffer {
  const secret = process.env.ENCRYPTION_KEY || process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("ENCRYPTION_KEY (or NEXTAUTH_SECRET) environment variable is not set");
  return deriveKey(secret);
}

/** Keys to try when decrypting: current key first, then the legacy NEXTAUTH_SECRET key. */
function getDecryptKeys(): Buffer[] {
  const keys = [getKey()];
  const legacy = process.env.NEXTAUTH_SECRET;
  if (process.env.ENCRYPTION_KEY && legacy) keys.push(deriveKey(legacy));
  return keys;
}

export function encrypt(text: string): string {
  if (!text) return "";
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [iv.toString("base64"), authTag.toString("base64"), encrypted.toString("base64")].join(":");
}

export function decrypt(encryptedText: string): string {
  if (!encryptedText) return "";
  const [ivB64, authTagB64, encryptedB64] = encryptedText.split(":");
  if (!ivB64 || !authTagB64 || !encryptedB64) return "";
  const iv = Buffer.from(ivB64, "base64");
  const authTag = Buffer.from(authTagB64, "base64");
  const encrypted = Buffer.from(encryptedB64, "base64");

  for (const key of getDecryptKeys()) {
    try {
      const decipher = createDecipheriv(ALGORITHM, key, iv);
      decipher.setAuthTag(authTag);
      return decipher.update(encrypted).toString("utf8") + decipher.final("utf8");
    } catch {
      // wrong key (or tampered data) — try the next one
    }
  }
  return "";
}
