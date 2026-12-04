import { NextRequest, NextResponse } from "next/server";
import { randomBytes, createCipheriv } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function encryptDestination(value: string) {
  const rawKey = process.env.PAYOUT_ENCRYPTION_KEY;
  if (!rawKey) throw new Error("PAYOUT_ENCRYPTION_KEY_MISSING");
  const key = /^[0-9a-f]{64}$/i.test(rawKey)
    ? Buffer.from(rawKey, "hex")
    : Buffer.from(rawKey, "base64");
  if (key.length !== 32) throw new Error("PAYOUT_ENCRYPTION_KEY_INVALID");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, ciphertext].map((part) => part.toString("base64url")).join(".");
}

function validIban(input: string) {
  const iban = input.replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (const char of rearranged) {
    const digits = /[A-Z]/.test(char) ? String(char.charCodeAt(0) - 55) : char;
    for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ error: "Accesso richiesto." }, { status: 401 });

    const body = await request.json();
    const amount = Number(body.amount);
    const method = body.method === "sepa" ? "sepa" : body.method === "paypal" ? "paypal" : null;
    const destination = typeof body.destination === "string" ? body.destination.trim() : "";

    if (!Number.isFinite(amount) || amount < 10 || Math.round(amount * 100) !== amount * 100) {
      return NextResponse.json({ error: "Importo minimo 10,00 €; usa al massimo due decimali." }, { status: 400 });
    }
    if (!method) return NextResponse.json({ error: "Metodo di prelievo non valido." }, { status: 400 });

    let normalized = destination;
    let masked = "";
    if (method === "paypal") {
      normalized = destination.toLowerCase();
      if (normalized.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
        return NextResponse.json({ error: "Inserisci un indirizzo email PayPal valido." }, { status: 400 });
      }
      const [local, domain] = normalized.split("@");
      masked = `${local.slice(0, 1)}***@${domain}`;
    } else {
      normalized = destination.replace(/\s+/g, "").toUpperCase();
      if (!validIban(normalized)) return NextResponse.json({ error: "IBAN non valido. Controlla il codice inserito." }, { status: 400 });
      masked = `${normalized.slice(0, 4)}••••••••••••${normalized.slice(-4)}`;
    }

    const encrypted = encryptDestination(normalized);
    const admin = createAdminClient();
    const { data, error: insertError } = await admin.rpc("create_withdrawal_request", {
      p_user_id: user.id,
      p_amount: amount,
      p_method: method,
      p_destination_encrypted: encrypted,
      p_destination_masked: masked,
    });
    if (insertError) {
      const message = insertError.message.includes("insufficient_available_balance")
        ? "Saldo disponibile insufficiente: sono inclusi anche i prelievi già in attesa."
        : insertError.message.includes("wallet_not_found")
          ? "Il tuo wallet EUR non è ancora disponibile."
          : "Non è stato possibile creare la richiesta. Riprova.";
      return NextResponse.json({ error: message }, { status: 400 });
    }
    return NextResponse.json({ ok: true, request: { id: data.id, amount: data.amount, method: data.method, masked: data.destination_masked, status: data.status } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("PAYOUT_ENCRYPTION_KEY")) {
      return NextResponse.json({ error: "Prelievi non ancora attivi: configurazione di cifratura mancante sul server." }, { status: 503 });
    }
    console.error("Withdrawal request failed", message);
    return NextResponse.json({ error: "Errore interno durante la richiesta." }, { status: 500 });
  }
}
