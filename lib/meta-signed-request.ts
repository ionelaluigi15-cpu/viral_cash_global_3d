import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

export function parseMetaSignedRequest(value: string) {
  const secret = process.env.META_APP_SECRET;
  if (!secret) throw new Error("META_APP_SECRET non configurato.");
  const parts = value.split(".");
  if (parts.length !== 2) throw new Error("signed_request non valido.");
  const [encodedSignature, encodedPayload] = parts;
  const signature = Buffer.from(encodedSignature.replace(/-/g, "+").replace(/_/g, "/"), "base64");
  const expected = createHmac("sha256", secret)
    .update(encodedPayload.replace(/-/g, "+").replace(/_/g, "/"))
    .digest();
  if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) {
    throw new Error("Firma Meta non valida.");
  }
  const payload = JSON.parse(Buffer.from(encodedPayload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
  if (payload.algorithm && payload.algorithm.toUpperCase() !== "HMAC-SHA256") {
    throw new Error("Algoritmo signed_request non supportato.");
  }
  if (!payload.user_id || !/^\d+$/.test(String(payload.user_id))) {
    throw new Error("ID utente Meta mancante.");
  }
  return { userId: String(payload.user_id) };
}
