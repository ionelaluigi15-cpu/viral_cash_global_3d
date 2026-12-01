import { createCipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";

function getEncryptionKey(): Buffer {
  const encoded = process.env.YOUTUBE_TOKEN_ENCRYPTION_KEY;
  if (!encoded) {
    throw new Error("YOUTUBE_TOKEN_ENCRYPTION_KEY is not configured");
  }

  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32) {
    throw new Error("YOUTUBE_TOKEN_ENCRYPTION_KEY must decode to 32 bytes");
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
