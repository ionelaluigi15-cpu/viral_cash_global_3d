import Link from "next/link";

const features = [
  {
    title: "SOCIAL",
    description: "Collega il tuo mondo social",
  },
  {
    title: "MICROTASK",
    description: "Partecipa alle attività digitali",
  },
  {
    title: "GLOBAL",
    description: "Esplora opportunità internazionali",
  },
];

export default function Home() {
  return (
    <main className="min-h-screen overflow-x-hidden bg-[#08090d] text-white">
      <nav className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3 border-b border-[#d9b568]/20 px-4 py-4 sm:px-6 sm:py-5">
        <Link
          href="/"
          aria-label="VIRAL CASH GLOBAL - Homepage"
          className="text-sm font-bold tracking-wide text-[#d9b568] sm:text-xl"
        >
          VIRAL CASH GLOBAL
        </Link>

        <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/auth/login"
            className="rounded-lg border border-[#d9b568]/50 px-3 py-2 text-xs transition hover:bg-[#d9b568]/10 sm:px-4 sm:text-sm"
          >
            Accedi
          </Link>
          <Link
            href="/auth/sign-up"
            className="rounded-lg bg-[#d9b568] px-3 py-2 text-xs font-semibold text-black transition hover:bg-[#e5c782] sm:px-4 sm:text-sm"
          >
            Registrati
          </Link>
        </div>
      </nav>

      <section className="mx-auto flex w-full max-w-7xl flex-col items-center px-4 pb-14 pt-16 text-center sm:px-6 sm:pb-20 sm:pt-24">
        <p className="mb-5 max-w-full text-[10px] font-medium tracking-[0.18em] text-[#d9b568] sm:mb-7 sm:text-sm sm:tracking-[0.24em]">
          IL FUTURO DELLA MONETIZZAZIONE SOCIAL
        </p>

        <h1 className="w-full max-w-4xl break-words text-[clamp(1.65rem,6.2vw,4.5rem)] font-extrabold leading-[1.12] tracking-tight sm:text-[clamp(2.5rem,6vw,4.5rem)]">
          TRASFORMA LA TUA
          <span className="block py-1 text-[#d9b568]">PRESENZA SOCIAL</span>
          IN OPPORTUNITÀ
        </h1>

        <p className="mt-6 max-w-2xl text-sm leading-7 text-gray-400 sm:mt-8 sm:text-lg sm:leading-8">
          Entra nel mondo VIRAL CASH GLOBAL. Connettiti, partecipa, crea
          opportunità e trasforma la tua attività online in un nuovo percorso
          digitale.
        </p>

        <div className="mt-8 flex w-full max-w-sm flex-col gap-3 sm:mt-10 sm:max-w-xs">
          <Link
            href="/auth/sign-up"
            className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[#d9b568] px-6 py-3 text-sm font-bold text-black transition hover:bg-[#e5c782] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d9b568] sm:text-base"
          >
            INIZIA ORA
          </Link>
          <p className="text-xs text-gray-500">
            Hai già un account?{" "}
            <Link
              href="/auth/login"
              className="font-semibold text-[#d9b568] underline underline-offset-4"
            >
              Accedi
            </Link>
          </p>
        </div>

        <div className="mt-14 grid w-full max-w-5xl grid-cols-1 gap-4 sm:mt-20 sm:grid-cols-3 sm:gap-5">
          {features.map((feature) => (
            <article
              key={feature.title}
              className="flex min-h-36 flex-col items-center justify-center rounded-2xl border border-[#d9b568]/20 bg-[#11141b] px-5 py-7 transition hover:border-[#d9b568]/45 sm:min-h-40 sm:px-6"
            >
              <h2 className="mb-3 text-xl font-bold text-[#d9b568] sm:text-2xl">
                {feature.title}
              </h2>
              <p className="text-center text-sm leading-6 text-gray-400 sm:text-base">
                {feature.description}
              </p>
            </article>
          ))}
        </div>
      </section>

      <footer className="border-t border-[#d9b568]/10 px-4 py-7 text-center text-xs text-gray-500">
        <p>© 2026 VIRAL CASH GLOBAL</p>
        <p className="mt-2">GLOBAL CREATOR NETWORK</p>
        <div className="mt-4 flex flex-wrap justify-center gap-x-5 gap-y-2">
          <Link href="/privacy-policy" className="text-[#d9b568] underline underline-offset-4">
            Privacy Policy
          </Link>
          <Link href="/data-deletion" className="text-[#d9b568] underline underline-offset-4">
            Cancellazione dati
          </Link>
        </div>
      </footer>
    </main>
  );
}
