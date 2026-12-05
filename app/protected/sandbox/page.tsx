import { connection } from "next/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import Link from "next/link";

const PATH = "/protected/sandbox";
const input = "mt-1 w-full rounded-xl border border-[#d9b568]/30 bg-[#08090d] p-3 text-white";
const gold = "w-full rounded-xl bg-[#d9b568] p-3 font-bold text-black";

async function context() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/auth/login");
  const { data: admin } = await supabase.from("admin_users").select("user_id").eq("user_id", user.id).maybeSingle();
  return { supabase, user, isAdmin: !!admin };
}

async function submitTikTok(formData: FormData) {
  "use server";
  const { supabase, user } = await context();
  const campaignId = String(formData.get("campaign_id") ?? "");
  const profile = String(formData.get("profile") ?? "").trim();
  const video = String(formData.get("video") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();
  const validHttps = (value: string) => { try { return new URL(value).protocol === "https:"; } catch { return false; } };
  if (!/^[0-9a-f-]{36}$/i.test(campaignId) || !validHttps(profile) || !validHttps(video) || note.length < 10 || note.length > 2000) redirect(PATH + "?result=invalid");
  const { data: campaign } = await supabase.from("sandbox_campaigns").select("id").eq("id", campaignId).eq("status", "open").maybeSingle();
  if (!campaign) redirect(PATH + "?result=closed");
  const { error } = await supabase.from("sandbox_campaign_submissions").insert({ campaign_id: campaignId, user_id: user.id, tiktok_profile_url: profile, video_url: video, creator_note: note });
  if (error) redirect(PATH + (error.code === "23505" ? "?result=duplicate" : "?result=error"));
  revalidatePath(PATH);
  redirect(PATH + "?result=sent");
}

async function submitFundingTest(formData: FormData) {
  "use server";
  const { supabase, user } = await context();
  const campaignId = String(formData.get("campaign_id") ?? "");
  const rawAmount = String(formData.get("amount") ?? "").trim();
  const amount = Number(rawAmount);
  const reference = String(formData.get("reference") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(campaignId) || !/^\d+(\.\d{1,2})?$/.test(rawAmount) || !Number.isFinite(amount) || amount <= 0 || amount > 10000000 || reference.length < 3 || reference.length > 200 || note.length < 5 || note.length > 1000) redirect(PATH + "?result=invalid_funding");
  const { error } = await supabase.from("sandbox_funding_submissions").insert({ campaign_id: campaignId, submitted_by: user.id, simulated_amount: amount, simulated_reference: reference, simulated_evidence_note: note });
  if (error) redirect(PATH + "?result=funding_error");
  revalidatePath(PATH);
  redirect(PATH + "?result=funding_sent");
}

async function reviewFunding(formData: FormData) {
  "use server";
  const { user, isAdmin } = await context();
  if (!isAdmin) redirect("/protected");

  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  const note = String(formData.get("note") ?? "").trim();
  const validId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (!validId.test(id) || !["simulated_verified", "simulated_rejected"].includes(status) || note.length < 5 || note.length > 1000) {
    redirect(PATH + "?result=review_error");
  }

  const adminClient = createAdminClient();
  const { data, error } = await adminClient
    .from("sandbox_funding_submissions")
    .update({
      status,
      admin_note: note,
      reviewed_by: user.id,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();

  if (error || !data) redirect(PATH + "?result=review_error");
  revalidatePath(PATH);
  revalidatePath("/protected/admin");
  redirect(PATH + "?result=reviewed");
}

async function reviewParticipation(formData: FormData) {
  "use server";
  const { user, isAdmin } = await context();
  if (!isAdmin) redirect("/protected");

  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  const note = String(formData.get("note") ?? "").trim();
  const validId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (!validId.test(id) || !["simulated_approved", "simulated_rejected"].includes(status) || note.length < 5 || note.length > 1000) {
    redirect(PATH + "?result=review_error");
  }

  const adminClient = createAdminClient();
  const { data, error } = await adminClient
    .from("sandbox_campaign_submissions")
    .update({
      status,
      review_note: note,
      reviewed_by: user.id,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();

  if (error || !data) redirect(PATH + "?result=review_error");
  revalidatePath(PATH);
  revalidatePath("/protected/admin");
  redirect(PATH + "?result=reviewed");
}

const labels: Record<string,string> = {
  sent: "Candidatura sandbox inviata. Nessuna ricompensa reale è stata generata.",
  duplicate: "Hai già inviato una candidatura sandbox per questa campagna.",
  invalid: "Controlla i link HTTPS e la descrizione (minimo 10 caratteri).",
  closed: "Campagna sandbox non disponibile.",
  error: "Invio non riuscito.",
  funding_sent: "Test finanziamento registrato in sandbox. Nessun pagamento o accredito è avvenuto.",
  invalid_funding: "Dati del test non validi.",
  funding_error: "Impossibile registrare il test finanziamento.",
  reviewed: "Esito simulato salvato. Wallet e budget reali non sono stati modificati.",
  review_error: "Revisione sandbox non riuscita."
};

export default async function SandboxPage({ searchParams }: { searchParams: Promise<{result?: string}> }) {
  await connection();
  const { supabase, user, isAdmin } = await context();
  const { result } = await searchParams;
  const [{ data: campaigns }, { data: myFunding }, { data: mySubmissions }] = await Promise.all([
    supabase.from("sandbox_campaigns").select("*").eq("status","open").order("created_at",{ascending:false}),
    supabase.from("sandbox_funding_submissions").select("*").order("created_at",{ascending:false}),
    supabase.from("sandbox_campaign_submissions").select("*").order("created_at",{ascending:false})
  ]);
  const funding = isAdmin ? myFunding ?? [] : (myFunding ?? []).filter((x) => x.submitted_by === user.id);
  const submissions = isAdmin ? mySubmissions ?? [] : (mySubmissions ?? []).filter((x) => x.user_id === user.id);
  return <main className="min-h-screen bg-[#08090d] px-5 py-10 text-white"><div className="mx-auto max-w-5xl">
    <Link href="/protected" className="text-[#d9b568]">← Torna alla dashboard</Link>
    <p className="mt-8 tracking-[0.3em] text-[#d9b568]">VIRAL CASH GLOBAL</p>
    <h1 className="mt-3 text-4xl font-black">SANDBOX <span className="text-[#d9b568]">LAB</span></h1>
    <p className="mt-3 text-gray-400">Ambiente di prova isolato per finanziamenti e candidature TikTok.</p>
    <div className="my-6 rounded-xl border border-green-500/30 bg-green-950/40 p-4 text-green-200"><strong>MODALITÀ SIMULAZIONE</strong><p className="mt-1 text-sm">I dati sono salvati in tabelle sandbox separate. Nessun pagamento, wallet, saldo, budget reale o accredito viene modificato.</p></div>
    {result && labels[result] && <p className="mb-6 rounded-xl bg-[#171b24] p-4">{labels[result]}</p>}
    <section className="grid gap-6 md:grid-cols-2">
      {campaigns?.map((c) => <article key={c.id} className="rounded-2xl border border-[#d9b568]/30 bg-[#11141b] p-6">
        <p className="text-sm text-[#d9b568]">{c.platform} · CAMPAGNA DIMOSTRATIVA</p><h2 className="mt-2 text-2xl font-bold">{c.title}</h2><p className="mt-3 text-gray-400">{c.description}</p>
        <p className="mt-4 rounded-lg bg-black p-3">Ricompensa simulata: <strong>€ {Number(c.simulated_reward).toFixed(2)}</strong> · Nessun accredito</p>
        <form action={submitTikTok} className="mt-5 space-y-3"><input type="hidden" name="campaign_id" value={c.id}/>
          <label className="block text-sm">Link profilo TikTok<input name="profile" type="url" required placeholder="https://www.tiktok.com/@..." className={input}/></label>
          <label className="block text-sm">Link video di prova<input name="video" type="url" required placeholder="https://www.tiktok.com/@.../video/..." className={input}/></label>
          <label className="block text-sm">Nota candidatura<textarea name="note" minLength={10} maxLength={2000} required className={input} rows={3} placeholder="Descrivi il contenuto (può essere un link dimostrativo)"/></label>
          <button className={gold}>INVIA CANDIDATURA TEST</button>
        </form>
      </article>)}
    </section>
    <section className="mt-8 rounded-2xl border border-[#d9b568]/30 bg-[#11141b] p-6"><h2 className="text-2xl font-bold text-[#d9b568]">TEST MODULO FINANZIAMENTI</h2><p className="my-2 text-sm text-gray-400">Inserisci dati fittizi: questa procedura non accetta né verifica pagamenti reali.</p>
      {campaigns?.[0] && <form action={submitFundingTest} className="mt-4 grid gap-3 md:grid-cols-2"><input type="hidden" name="campaign_id" value={campaigns[0].id}/>
        <label className="text-sm">Importo simulato (€)<input name="amount" type="number" min="0.01" step="0.01" required className={input} placeholder="500"/></label>
        <label className="text-sm">Riferimento fittizio<input name="reference" required minLength={3} maxLength={200} className={input} placeholder="SANDBOX-TEST-001"/></label>
        <label className="text-sm md:col-span-2">Nota / documento simulato<textarea name="note" required minLength={5} maxLength={1000} className={input} rows={2} placeholder="Ricevuta fittizia per test del flusso"/></label>
        <button className={gold+" md:col-span-2"}>REGISTRA TEST FINANZIAMENTO</button>
      </form>}
    </section>
    <section className="mt-8 rounded-2xl border border-[#d9b568]/30 bg-[#11141b] p-6"><h2 className="text-xl font-bold text-[#d9b568]">{isAdmin ? "REVISIONE SANDBOX ADMIN" : "LE MIE PROVE SANDBOX"}</h2>
      <h3 className="mt-5 font-semibold">Candidature TikTok ({submissions.length})</h3>
      <div className="mt-3 space-y-3">{submissions.map((s) => <div key={s.id} className="rounded-lg bg-black p-4 text-sm"><p className="font-semibold break-all">{s.tiktok_profile_url}</p><a className="text-[#d9b568] underline break-all" href={s.video_url} target="_blank" rel="noreferrer">Apri video di prova</a><p className="mt-1 text-gray-400">{s.creator_note}</p><p className="mt-2">Esito: <strong>{s.status}</strong></p>{isAdmin && s.status==="pending" && <form action={reviewParticipation} className="mt-3 space-y-2"><input type="hidden" name="id" value={s.id}/><input name="note" required minLength={5} maxLength={1000} className={input} placeholder="Nota revisione (min. 5 caratteri)"/><div className="grid grid-cols-2 gap-2"><button name="status" value="simulated_approved" className={gold}>APPROVA TEST</button><button name="status" value="simulated_rejected" className="rounded-xl border border-red-500/40 p-3 text-red-300">RIFIUTA TEST</button></div></form>}</div>)}</div>
      <h3 className="mt-7 font-semibold">Test finanziamenti ({funding.length})</h3><div className="mt-3 space-y-3">{funding.map((f) => <div key={f.id} className="rounded-lg bg-black p-4 text-sm"><p>Importo simulato: <strong>€ {Number(f.simulated_amount).toFixed(2)}</strong></p><p>Riferimento: {f.simulated_reference}</p><p>Nota: {f.simulated_evidence_note}</p><p>Esito: <strong>{f.status}</strong></p>{isAdmin && f.status==="pending" && <form action={reviewFunding} className="mt-3 space-y-2"><input type="hidden" name="id" value={f.id}/><input name="note" required minLength={5} maxLength={1000} className={input} placeholder="Nota revisione"/><div className="grid grid-cols-2 gap-2"><button name="status" value="simulated_verified" className={gold}>VERIFICA TEST</button><button name="status" value="simulated_rejected" className="rounded-xl border border-red-500/40 p-3 text-red-300">RIFIUTA TEST</button></div></form>}</div>)}</div>
    </section>
    <p className="mt-8 text-center text-xs text-gray-500">SANDBOX ONLY · Nessun impatto su wallet, reward_transactions o campagne reali.</p>
  </div></main>;
}
