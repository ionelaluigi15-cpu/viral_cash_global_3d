import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import WithdrawalForm from "@/components/withdrawal-form";

function money(value: number) {
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(value);
}

const labels: Record<string, string> = {
  pending: "In attesa di verifica",
  processing: "In elaborazione",
  paid: "Pagato",
  rejected: "Rifiutato",
  failed: "Non riuscito",
};

export default async function WalletPage() {
  await connection();
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/auth/login");

  const [walletResult, requestsResult] = await Promise.all([
    supabase.from("wallets").select("balance,currency").eq("user_id", user.id).maybeSingle(),
    supabase.from("withdrawal_requests").select("id,amount,method,destination_masked,status,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(20),
  ]);
  const balance = Number(walletResult.data?.balance ?? 0);
  const reserved = (requestsResult.data ?? []).filter((r) => r.status === "pending" || r.status === "processing").reduce((sum, r) => sum + Number(r.amount), 0);
  const available = Math.max(0, balance - reserved);

  return (
    <main className="min-h-screen bg-[#08090d] px-5 py-10 text-white">
      <div className="mx-auto max-w-4xl">
        <Link href="/protected" className="text-[#d9b568]">← Torna alla dashboard</Link>
        <header className="my-8">
          <p className="tracking-[0.3em] text-sm text-[#d9b568]">VIRAL CASH GLOBAL</p>
          <h1 className="mt-3 text-4xl font-bold">GLOBAL <span className="text-[#d9b568]">PAYOUT CENTER</span></h1>
          <p className="mt-3 text-gray-400">Richieste di prelievo e storico pagamenti.</p>
          <p className="mt-2 text-xs text-gray-500">Account collegato al wallet: <span className="text-gray-300">{user.email ?? "Email non disponibile"}</span></p>
        </header>

        {walletResult.error || requestsResult.error ? (
          <p className="rounded-xl border border-red-500/30 p-4 text-red-300">Impossibile caricare i dati del wallet. Riprova più tardi.</p>
        ) : (
          <>
            <section className="grid gap-4 sm:grid-cols-3">
              <article className="rounded-2xl border border-[#d9b568]/20 bg-[#11141b] p-5"><p className="text-sm text-gray-400">Saldo wallet</p><p className="mt-2 text-2xl font-bold text-[#d9b568]">{money(balance)}</p></article>
              <article className="rounded-2xl border border-[#d9b568]/20 bg-[#11141b] p-5"><p className="text-sm text-gray-400">Richieste in sospeso</p><p className="mt-2 text-2xl font-bold">{money(reserved)}</p></article>
              <article className="rounded-2xl border border-[#d9b568]/20 bg-[#11141b] p-5"><p className="text-sm text-gray-400">Disponibile al prelievo</p><p className="mt-2 text-2xl font-bold text-green-400">{money(available)}</p></article>
            </section>

            <section className="mt-8 rounded-2xl border border-[#d9b568]/20 bg-[#11141b] p-6">
              <h2 className="text-xl font-bold text-[#d9b568]">Richiedi un prelievo</h2>
              <WithdrawalForm available={available} />
            </section>

            <section className="mt-8 rounded-2xl border border-[#d9b568]/20 bg-[#11141b] p-6">
              <h2 className="text-xl font-bold text-[#d9b568]">Le tue richieste</h2>
              {!requestsResult.data?.length ? <p className="mt-4 text-gray-400">Non hai ancora richieste di prelievo.</p> : <div className="mt-4 space-y-3">{requestsResult.data.map((item) => <article key={item.id} className="rounded-xl border border-white/10 bg-[#08090d] p-4"><div className="flex flex-wrap items-center justify-between gap-3"><p className="font-bold">{money(Number(item.amount))} · {item.method === "paypal" ? "PayPal" : "SEPA"}</p><span className="text-sm text-[#d9b568]">{labels[item.status] ?? item.status}</span></div><p className="mt-2 text-sm text-gray-400">Beneficiario: {item.destination_masked}</p><p className="mt-1 text-xs text-gray-500">{new Date(item.created_at).toLocaleString("it-IT", { timeZone: "Europe/Rome" })}</p></article>)}</div>}
            </section>
          </>
        )}
        <p className="mt-8 text-xs text-gray-500">Una richiesta non rappresenta una conferma di pagamento. I trasferimenti saranno attivati solo dopo il completamento delle verifiche e dei collegamenti ai sistemi di pagamento.</p>
      </div>
    </main>
  );
}
