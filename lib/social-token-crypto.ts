import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

function decodeKey(encoded: string | undefined, name: string) {
  if (!encoded) return null;
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32) {
    throw new Error(`${name} deve essere una chiave base64 da 32 byte.`);
  }
  return key;
}

function getEncryptionKey() {
  const key = decodeKey(
    process.env.SOCIAL_TOKEN_ENCRYPTION_KEY || process.env.YOUTUBE_TOKEN_ENCRYPTION_KEY,
    "SOCIAL_TOKEN_ENCRYPTION_KEY"
  );
  if (!key) throw new Error("SOCIAL_TOKEN_ENCRYPTION_KEY mancante.");
  return key;
}

function getDecryptionKeys(): Buffer[] {
  // Support legacy YouTube tokens encrypted with the dedicated key.
  const keys: Buffer[] = [];
  const socialEncoded = process.env.SOCIAL_TOKEN_ENCRYPTION_KEY;
  const youtubeEncoded = process.env.YOUTUBE_TOKEN_ENCRYPTION_KEY;

  if (socialEncoded) keys.push(decodeKey(socialEncoded, "SOCIAL_TOKEN_ENCRYPTION_KEY")!);
  if (youtubeEncoded) {
    const youtubeKey = decodeKey(youtubeEncoded, "YOUTUBE_TOKEN_ENCRYPTION_KEY")!;
    if (!keys.some((key) => key.equals(youtubeKey))) keys.push(youtubeKey);
  }

  if (!keys.length) throw new Error("Nessuna chiave di cifratura social configurata.");
  return keys;
}

export function encryptSocialToken(token: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), encrypted.toString("base64url")].join(".");
}

export function decryptSocialToken(payload: string) {
  const [version, ivPart, tagPart, encryptedPart] = payload.split(".");
  if (version !== "v1" || !ivPart || !tagPart || !encryptedPart) {
    throw new Error("Formato token cifrato non valido.");
  }

  const iv = Buffer.from(ivPart, "base64url");
  const tag = Buffer.from(tagPart, "base64url");
  const encrypted = Buffer.from(encryptedPart, "base64url");
  let lastError: unknown;

  for (const key of getDecryptionKeys()) {
    try {
      const decipher = createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
    } catch (error) {
      lastError = error;
    }
  }

  throw new Error("Token non decifrabile con le chiavi social configurate.", {
    cause: lastError,
  });
}
