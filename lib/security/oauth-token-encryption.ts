import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";

function getEncryptionKey(): Buffer {
  // Prefer the platform-neutral key for new providers. The legacy YouTube
  // variable remains a fallback so already-encrypted YouTube tokens continue
  // to decrypt during the migration.
  const encoded =
    process.env.OAUTH_TOKEN_ENCRYPTION_KEY ??
    process.env.YOUTUBE_TOKEN_ENCRYPTION_KEY;

  if (!encoded) {
    throw new Error("OAuth token encryption key is not configured");
  }

  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32) {
    throw new Error("OAuth token encryption key must decode to 32 bytes");
  }
  return key;
}

/**
 * Encrypt an OAuth token using AES-256-GCM.
 * Output format: v1.<iv>.<auth-tag>.<ciphertext>, base64url encoded.
 */
export function encryptOAuthToken(value: string): string {
  if (!value) throw new Error("Cannot encrypt an empty OAuth token");

  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, getEncryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return [
    "v1",
    iv.toString("base64url"),
    tag.toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

/** Decrypt only inside trusted server-side code. Never return plaintext to clients. */
export function decryptOAuthToken(payload: string): string {
  const [version, ivPart, tagPart, ciphertextPart, extra] = payload.split(".");
  if (version !== "v1" || !ivPart || !tagPart || !ciphertextPart || extra) {
    throw new Error("Unsupported or malformed encrypted OAuth token");
  }

  const decipher = createDecipheriv(
    ALGORITHM,
    getEncryptionKey(),
    Buffer.from(ivPart, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tagPart, "base64url"));

  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextPart, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}
