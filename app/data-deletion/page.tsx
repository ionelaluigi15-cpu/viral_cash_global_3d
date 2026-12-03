import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Cancellazione dei dati | VIRAL CASH GLOBAL",
  description: "Come richiedere la cancellazione dei dati personali e dei collegamenti social.",
};

export default async function DataDeletionPage({ searchParams }: { searchParams: Promise<{ confirmation_code?: string }> }) {
  const { confirmation_code } = await searchParams;
  return (
    <main className="min-h-screen bg-[#08090d] px-4 py-12 text-white sm:px-6">
      <article className="mx-auto max-w-3xl rounded-2xl border border-[#d9b568]/25 bg-[#11141b] p-6 sm:p-10">
        <p className="text-xs font-semibold tracking-[0.25em] text-[#d9b568]">VIRAL CASH GLOBAL</p>
        <h1 className="mt-3 text-3xl font-bold">Cancellazione dei dati</h1>
        {confirmation_code ? (
          <div className="mt-6 rounded-xl border border-[#d9b568]/40 bg-black/30 p-5">
            <h2 className="font-semibold text-[#d9b568]">Richiesta di cancellazione ricevuta</h2>
            <p className="mt-2 text-sm leading-6 text-gray-300">Codice di conferma: <strong className="text-white">{confirmation_code}</strong>. Se la richiesta riguarda dati non eliminati automaticamente dal collegamento Instagram, contatta il titolare usando l’indirizzo indicato qui sotto.</p>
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
        <p className="mt-2 leading-7 text-gray-300">Quando riceviamo una richiesta valida di revoca/cancellazione tramite Meta, eliminiamo i token di accesso e i dati di collegamento Instagram presenti nei nostri sistemi, ove identificabili. La cancellazione dell’account VIRAL CASH GLOBAL e degli altri dati dell’account viene gestita separatamente su richiesta via email. Alcuni dati possono essere conservati solo se richiesto dalla legge o per tutelare diritti in sede giudiziaria.</p>
        <p className="mt-7 text-sm text-gray-400">Titolare: Ionela Maxim, Via Semaforo 22, 96100 Siracusa (SR), Italia.</p>
        <Link className="mt-6 inline-block text-[#d9b568] underline" href="/">Torna alla home</Link>
      </article>
    </main>
  );
}
