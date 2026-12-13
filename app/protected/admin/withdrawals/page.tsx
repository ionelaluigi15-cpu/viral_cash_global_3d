import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { WithdrawalReviewActions } from "@/components/admin/withdrawal-review-actions";

const labels: Record<string, string> = {
  pending: "In attesa di verifica",
  processing: "In elaborazione",
  paid: "Pagato",
  rejected: "Rifiutato",
  failed: "Non riuscito",
};
function money(value: number) {
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(value);
}

export default async function AdminWithdrawalsPage() {
  await connection();
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/auth/login");
  const { data: adminUser, error: adminError } = await supabase.from("admin_users").select("user_id").eq("user_id", user.id).maybeSingle();
  if (adminError || !adminUser) redirect("/protected");

  const db = createAdminClient();
  const { data, error: listError } = await db.from("withdrawal_requests").select("id,user_id,amount,currency,method,destination_masked,status,admin_note,created_at").order("created_at", { ascending: false }).limit(100);
  const rows = data ?? [];
  const totalPending = rows.filter((row) => row.status === "pending" || row.status === "processing").reduce((sum, row) => sum + Number(row.amount), 0);

  return (
    <main className="min-h-screen bg-[#08090d] px-5 py-10 text-white">
      <div className="mx-auto max-w-6xl">
        <Link href="/protected/admin" className="text-[#d9b568]">← Torna al pannello Admin</Link>
        <header className="my-8">
          <p className="text-sm tracking-[0.3em] text-[#d9b568]">VIRAL CASH GLOBAL</p>
          <h1 className="mt-3 text-4xl font-bold">PAYOUT <span className="text-[#d9b568]">REQUESTS</span></h1>
          <p className="mt-3 text-gray-400">Richieste ricevute dagli utenti. Questa prima versione è in sola lettura.</p>
        </header>
        {listError ? <p className="rounded-xl border border-red-500/30 p-4 text-red-300">Errore nel caricamento delle richieste.</p> : <>
          <section className="grid gap-4 sm:grid-cols-3">
            <article className="rounded-2xl border border-[#d9b568]/20 bg-[#11141b] p-5"><p className="text-sm text-gray-400">Richieste caricate</p><p className="mt-2 text-2xl font-bold">{rows.length}</p></article>
            <article className="rounded-2xl border border-[#d9b568]/20 bg-[#11141b] p-5"><p className="text-sm text-gray-400">In attesa / lavorazione</p><p className="mt-2 text-2xl font-bold">{rows.filter((row) => row.status === "pending" || row.status === "processing").length}</p></article>
            <article className="rounded-2xl border border-[#d9b568]/20 bg-[#11141b] p-5"><p className="text-sm text-gray-400">Importo da gestire</p><p className="mt-2 text-2xl font-bold text-[#d9b568]">{money(totalPending)}</p></article>
          </section>
          <section className="mt-8 space-y-3">
            {rows.length === 0 ? <p className="text-gray-400">Nessuna richiesta ricevuta.</p> : rows.map((row) => <article key={row.id} className="rounded-2xl border border-[#d9b568]/20 bg-[#11141b] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3"><p className="font-bold">{money(Number(row.amount))} · {row.method === "paypal" ? "PayPal" : "SEPA"}</p><span className="text-sm text-[#d9b568]">{labels[row.status] ?? row.status}</span></div>
              <p className="mt-3 text-sm text-gray-300">Destinazione: {row.destination_masked}</p>
              <p className="mt-1 break-all text-xs text-gray-500">Utente: {row.user_id}</p>
              <p className="mt-1 text-xs text-gray-500">{new Date(row.created_at).toLocaleString("it-IT", { timeZone: "Europe/Rome" })}</p>
              {row.admin_note && <p className="mt-3 text-sm text-gray-400">Nota: {row.admin_note}</p>}
              <WithdrawalReviewActions requestId={row.id} status={row.status} />
            </article>)}
          </section>
        </>}
        <div className="mt-8 rounded-xl border border-yellow-500/30 bg-yellow-950/20 p-4 text-sm text-yellow-300">
          Nessun pagamento viene eseguito da questa schermata. Prima di abilitare l'esecuzione occorrono credenziali PayPal Payouts verificate e una procedura SEPA autorizzata.
        </div>
      </div>
    </main>
  );
}
