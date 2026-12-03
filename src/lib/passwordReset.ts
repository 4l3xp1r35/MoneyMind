import { createHash, randomBytes } from "crypto";

/** Reset tokens are stored in the VerificationToken table with this identifier prefix. */
export const RESET_IDENTIFIER_PREFIX = "password-reset:";
export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour

export function generateResetToken() {
  return randomBytes(32).toString("hex");
}

/** Only the hash is persisted, so a leaked DB row can't be used to reset a password. */
export function hashResetToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
