"use client";

import { useState } from "react";

type Method = "paypal" | "sepa";

export default function WithdrawalForm({ available }: { available: number }) {
  const [method, setMethod] = useState<Method>("paypal");
  const [amount, setAmount] = useState("");
  const [destination, setDestination] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/wallet/withdrawals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: Number(amount), method, destination }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Richiesta non riuscita.");
      setMessage("Richiesta registrata. Stato: IN ATTESA DI VERIFICA.");
      setAmount("");
      setDestination("");
      window.location.reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Errore imprevisto.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-6 space-y-4">
      <div>
        <label htmlFor="withdraw-method" className="mb-2 block text-sm text-gray-300">Metodo di pagamento</label>
        <select id="withdraw-method" value={method} onChange={(e) => setMethod(e.target.value as Method)} className="w-full rounded-xl border border-[#d9b568]/30 bg-[#08090d] p-3 text-white">
          <option value="paypal">PayPal</option>
          <option value="sepa">Bonifico SEPA</option>
        </select>
      </div>
      <div>
        <label htmlFor="withdraw-amount" className="mb-2 block text-sm text-gray-300">Importo da prelevare (EUR)</label>
        <input id="withdraw-amount" type="number" min="10" max={available} step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="10,00" className="w-full rounded-xl border border-[#d9b568]/30 bg-[#08090d] p-3 text-white" />
        <p className="mt-1 text-xs text-gray-500">Minimo 10,00 €. Disponibile ora: {new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(available)}</p>
      </div>
      <div>
        <label htmlFor="withdraw-destination" className="mb-2 block text-sm text-gray-300">{method === "paypal" ? "Email associata a PayPal" : "IBAN del conto beneficiario"}</label>
        <input id="withdraw-destination" required autoComplete="off" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder={method === "paypal" ? "nome@email.com" : "IT00 A000 0000 0000 0000 0000 000"} className="w-full rounded-xl border border-[#d9b568]/30 bg-[#08090d] p-3 text-white" />
      </div>
      <p className="text-xs text-gray-500">I dati del beneficiario vengono cifrati sul server. L'invio della richiesta non equivale a un pagamento: sarà verificata prima dell'esecuzione.</p>
      {message && <p role="status" className="rounded-xl border border-[#d9b568]/30 p-3 text-sm text-[#d9b568]">{message}</p>}
      <button disabled={busy || available < 10} className="w-full rounded-xl bg-[#d9b568] p-4 font-bold text-black disabled:cursor-not-allowed disabled:opacity-50">{busy ? "INVIO IN CORSO…" : "INVIA RICHIESTA DI PRELIEVO"}</button>
    </form>
  );
}
