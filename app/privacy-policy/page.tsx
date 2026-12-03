import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Informativa Privacy | VIRAL CASH GLOBAL",
  description: "Informativa sul trattamento dei dati personali di VIRAL CASH GLOBAL.",
};

const sections = [
  ["1. Titolare del trattamento", "Il titolare del trattamento è Ionela Maxim, con sede/indirizzo di contatto in Via Semaforo 22, 96100 Siracusa (SR), Italia. Per richieste relative alla privacy: ionelaluigi15@gmail.com."],
  ["2. Dati trattati", "A seconda delle funzioni utilizzate, VIRAL CASH GLOBAL può trattare dati di registrazione e account (ad esempio indirizzo email e identificativo utente), dati tecnici e di sicurezza, informazioni sui profili social collegati (ad esempio nome utente e identificativo del profilo), token di autorizzazione e statistiche rese disponibili dalle piattaforme social tramite le API autorizzate. Non chiediamo le password dei tuoi account social."],
  ["3. Finalità e base giuridica", "I dati sono trattati per creare e gestire l’account, fornire le funzioni richieste, collegare i profili social su tua iniziativa, mostrare le statistiche autorizzate, proteggere la piattaforma e gestire richieste di assistenza. Le basi giuridiche applicabili sono l’esecuzione del servizio richiesto, il consenso o l’autorizzazione prestata tramite la piattaforma social e, ove applicabile, il legittimo interesse alla sicurezza e alla prevenzione degli abusi."],
  ["4. Collegamenti con Meta e altri social", "Quando colleghi Instagram o un altro social, la piattaforma interessata può comunicarci i dati necessari alla funzione autorizzata. L’accesso dipende dai permessi concessi, dalle impostazioni dell’account e dalle approvazioni/API della piattaforma. Puoi revocare l’autorizzazione anche dalle impostazioni del social. VIRAL CASH GLOBAL non controlla le piattaforme esterne né le loro informative."],
  ["5. Destinatari e fornitori", "I dati possono essere trattati dai fornitori tecnici necessari all’erogazione del servizio, inclusi servizi di hosting, infrastruttura, autenticazione e database, nonché dalle piattaforme social collegate. Tali soggetti operano secondo i rispettivi ruoli e accordi. I dati non sono venduti."],
  ["6. Trasferimenti fuori dallo SEE", "Alcuni fornitori o piattaforme possono trattare dati al di fuori dello Spazio economico europeo. In tali casi il trasferimento deve avvenire nel rispetto del GDPR, mediante una decisione di adeguatezza o garanzie appropriate, ove richieste."],
  ["7. Conservazione", "I dati sono conservati per il tempo necessario a fornire il servizio, mantenere la sicurezza e adempiere agli obblighi applicabili. I dati di collegamento social e i relativi token sono eliminati quando scolleghi il profilo o quando non sono più necessari, fatti salvi eventuali obblighi di legge. I tempi effettivi possono dipendere anche dai sistemi dei fornitori."],
  ["8. Sicurezza", "Adottiamo misure tecniche e organizzative ragionevoli per proteggere i dati. I token social sono conservati in forma cifrata lato server. Nessun sistema online può garantire sicurezza assoluta."],
  ["9. Diritti dell’interessato", "Nei casi previsti dal GDPR puoi chiedere accesso, rettifica, cancellazione, limitazione, portabilità e opposizione, oppure revocare il consenso senza pregiudicare la liceità del trattamento precedente. Puoi esercitare i diritti scrivendo a ionelaluigi15@gmail.com. Hai inoltre diritto di proporre reclamo al Garante per la protezione dei dati personali."],
  ["10. Minori", "Il servizio non è destinato a persone che non abbiano l’età minima richiesta dalla normativa applicabile per prestare validamente il consenso ai servizi online."],
  ["11. Modifiche", "Questa informativa può essere aggiornata per riflettere modifiche del servizio o della normativa. La versione pubblicata su questa pagina è quella attualmente applicabile."],
];

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-[#08090d] px-4 py-12 text-white sm:px-6">
      <article className="mx-auto max-w-4xl rounded-2xl border border-[#d9b568]/25 bg-[#11141b] p-6 sm:p-10">
        <p className="text-xs font-semibold tracking-[0.25em] text-[#d9b568]">VIRAL CASH GLOBAL</p>
        <h1 className="mt-3 text-3xl font-bold sm:text-4xl">Informativa sulla privacy</h1>
        <p className="mt-3 text-sm text-gray-400">Ultimo aggiornamento: 3 dicembre 2026</p>
        <p className="mt-6 leading-7 text-gray-300">Questa informativa descrive come vengono trattati i dati personali quando utilizzi VIRAL CASH GLOBAL e le funzioni di collegamento ai social network.</p>
        <div className="mt-8 space-y-7">
          {sections.map(([heading, body]) => (
            <section key={heading}>
              <h2 className="text-lg font-semibold text-[#d9b568]">{heading}</h2>
              <p className="mt-2 leading-7 text-gray-300">{body}</p>
            </section>
          ))}
        </div>
        <div className="mt-8 border-t border-white/10 pt-6 text-sm text-gray-400">
          <p>Contatto privacy: <a className="text-[#d9b568] underline" href="mailto:ionelaluigi15@gmail.com">ionelaluigi15@gmail.com</a></p>
          <p className="mt-2">Per richiedere la cancellazione dei dati: <Link className="text-[#d9b568] underline" href="/data-deletion">Cancellazione dei dati</Link>.</p>
          <Link className="mt-5 inline-block text-[#d9b568] underline" href="/">Torna alla home</Link>
        </div>
      </article>
    </main>
  );
}
