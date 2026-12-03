import type { Metadata } from "next";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = {
  title: "Cancellazione dei dati | VIRAL CASH GLOBAL",
  description: "Come richiedere la cancellazione dei dati personali e dei collegamenti social.",
};

export default async function DataDeletionPage({ searchParams }: { searchParams: Promise<{ confirmation_code?: string }> }) {
  const { confirmation_code } = await searchParams;
  let processed = false;
  if (confirmation_code && /^[a-f0-9]{36}$/.test(confirmation_code)) {
    try {
      const admin = createAdminClient();
      const { data } = await admin.from("meta_data_deletion_requests")
        .select("status, created_at")
        .eq("confirmation_code", confirmation_code)
        .maybeSingle();
      processed = data?.status === "completed";
    } catch {
      processed = false;
    }
  }

  return (
    <main className="min-h-screen bg-[#08090d] px-4 py-12 text-white sm:px-6">
      <article className="mx-auto max-w-3xl rounded-2xl border border-[#d9b568]/25 bg-[#11141b] p-6 sm:p-10">
        <p className="text-xs font-semibold tracking-[0.25em] text-[#d9b568]">VIRAL CASH GLOBAL</p>
        <h1 className="mt-3 text-3xl font-bold">Cancellazione dei dati</h1>
        {confirmation_code ? (
          <div className="mt-6 rounded-xl border border-[#d9b568]/40 bg-black/30 p-5">
            <h2 className="font-semibold text-[#d9b568]">{processed ? "Richiesta di cancellazione elaborata" : "Codice non trovato"}</h2>
            <p className="mt-2 text-sm leading-6 text-gray-300">
              {processed
                ? "Meta ha ricevuto la conferma che i dati di collegamento Instagram associati alla richiesta sono stati rimossi dai nostri sistemi, ove presenti."
                : "Non è stato possibile verificare questo codice. Contatta il titolare all’indirizzo indicato qui sotto."}
            </p>
            <p className="mt-2 break-all text-xs text-gray-500">Codice: {confirmation_code}</p>
          </div>
        ) : null}
        <p className="mt-6 leading-7 text-gray-300">Puoi chiedere in qualsiasi momento la cancellazione dei dati personali associati a VIRAL CASH GLOBAL, nei limiti previsti dalla normativa applicabile.</p>
        <h2 className="mt-7 text-xl font-semibold text-[#d9b568]">Come inviare la richiesta</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-6 leading-7 text-gray-300">
          <li>Scrivi a <a className="text-[#d9b568] underline" href="mailto:ionelaluigi15@gmail.com?subject=Richiesta%20cancellazione%20dati%20VIRAL%20CASH%20GLOBAL">ionelaluigi15@gmail.com</a>.</li>
          <li>Indica l’indirizzo email usato su VIRAL CASH GLOBAL e, se pertinente, il nome utente Instagram collegato.</li>
          <li>Scrivi “Richiesta cancellazione dati” nell’oggetto. Potremmo chiedere informazioni minime per verificare la titolarità della richiesta.</li>
        </ol>
        <h2 className="mt-7 text-xl font-semibold text-[#d9b568]">Dati Instagram</h2>
        <p className="mt-2 leading-7 text-gray-300">Quando Meta invia una richiesta valida di revoca/cancellazione, eliminiamo i token di accesso e i dati di collegamento Instagram identificati tramite l’ID utente Meta. La cancellazione dell’account VIRAL CASH GLOBAL e degli altri dati dell’account viene gestita separatamente su richiesta via email. Alcuni dati possono essere conservati solo se richiesto dalla legge o per tutelare diritti in sede giudiziaria.</p>
        <p className="mt-7 text-sm text-gray-400">Titolare: Ionela Maxim, Via Semaforo 22, 96100 Siracusa (SR), Italia.</p>
        <Link className="mt-6 inline-block text-[#d9b568] underline" href="/">Torna alla home</Link>
      </article>
    </main>
  );
}
