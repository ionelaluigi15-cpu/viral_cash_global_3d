"use client";

import { useState } from "react";

type Props = {
  requestId: string;
  status: string;
};

export function WithdrawalReviewActions({ requestId, status }: Props) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const actions =
    status === "pending"
      ? [
          { value: "processing", label: "Prendi in carico" },
          { value: "rejected", label: "Rifiuta" },
        ]
      : status === "processing"
        ? [
            { value: "rejected", label: "Rifiuta" },
            { value: "failed", label: "Segna non riuscito" },
          ]
        : [];

  async function review(nextStatus: string) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/withdrawals/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId, status: nextStatus, note }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        setMessage(result.error ?? "Operazione non riuscita.");
        return;
      }
      window.location.reload();
    } catch {
      setMessage("Errore di rete. Riprova.");
    } finally {
      setBusy(false);
    }
  }

  if (actions.length === 0) return null;

  return (
    <div className="mt-4 border-t border-white/10 pt-4">
      <label className="mb-2 block text-xs text-gray-400" htmlFor={`withdrawal-note-${requestId}`}>
        Nota amministrativa (facoltativa)
      </label>
      <textarea
        id={`withdrawal-note-${requestId}`}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        maxLength={1000}
        rows={2}
        disabled={busy}
        className="w-full rounded-lg border border-white/10 bg-[#08090d] p-3 text-sm text-white outline-none focus:border-[#d9b568]"
        placeholder="Aggiungi una nota per lo storico..."
      />
      <div className="mt-3 flex flex-wrap gap-2">
        {actions.map((action) => (
          <button
            key={action.value}
            type="button"
            disabled={busy}
            onClick={() => void review(action.value)}
            className="rounded-lg border border-[#d9b568]/40 px-4 py-2 text-sm text-[#d9b568] transition hover:bg-[#d9b568]/10 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Attendere..." : action.label}
          </button>
        ))}
      </div>
      {message && <p role="alert" className="mt-3 text-sm text-red-300">{message}</p>}
      <p className="mt-2 text-xs text-gray-500">
        La revisione aggiorna lo stato e registra l'operazione; non invia denaro.
      </p>
    </div>
  );
}
