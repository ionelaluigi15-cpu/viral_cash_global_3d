import { connection } from "next/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import Link from "next/link";
import { ArrowLeft, Megaphone, FileText } from "lucide-react";

const PATH = "/protected/admin/campaigns";
const platforms = ["Instagram", "TikTok", "YouTube", "Facebook"];
const statuses = ["pending", "active", "inactive"];

async function requireAdmin() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/auth/login");

  const { data: admin, error: adminError } = await supabase
    .from("admin_users").select("user_id").eq("user_id", user.id).maybeSingle();
  if (adminError || !admin) redirect("/protected");
  return { supabase, user };
}

async function saveCampaign(formData: FormData) {
  "use server";
  const { supabase } = await requireAdmin();

  const id = String(formData.get("id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const platform = String(formData.get("platform") ?? "");
  const status = String(formData.get("status") ?? "");
  const rawReward = String(formData.get("reward") ?? "");
  const reward = Number(rawReward);
  const rawBudget = String(formData.get("budget_total") ?? "");
  const budgetTotal = Number(rawBudget);
  const rawMaxParticipants = String(formData.get("max_participants") ?? "");
  const maxParticipants = Number(rawMaxParticipants);
  const campaignRules = String(formData.get("campaign_rules") ?? "").trim();

  if (!title || title.length > 200 || description.length > 5000 ||
      !platforms.includes(platform) || !statuses.includes(status) ||
      !/^\\d+(\\.\\d{1,2})?$/.test(rawReward) || !Number.isFinite(reward) ||
      reward < 0 || reward > 100000 ||
      !/^\\d+(\\.\\d{1,2})?$/.test(rawBudget) || !Number.isFinite(budgetTotal) ||
      budgetTotal <= 0 || budgetTotal > 10000000 ||
      !/^\\d+$/.test(rawMaxParticipants) || !Number.isInteger(maxParticipants) ||
      maxParticipants < 1 || maxParticipants > 100000 ||
      campaignRules.length < 10 || campaignRules.length > 5000 ||
      reward * maxParticipants > budgetTotal) redirect(`${PATH}?result=invalid`);

  if (id && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    redirect(`${PATH}?result=invalid`);
  }

  if (status === "active") {
    if (!id) redirect(`${PATH}?result=funding_required`);
    const { data: existing, error: fundingError } = await supabase
      .from("campaigns").select("budget_funded").eq("id", id).maybeSingle();
    if (fundingError || !existing?.budget_funded) redirect(`${PATH}?result=funding_required`);
  }

  const payload = {
    title, description, platform, reward, status,
    budget_total: budgetTotal,
    max_participants: maxParticipants,
    campaign_rules: campaignRules
  };
  const query = id
    ? supabase.from("campaigns").update(payload).eq("id", id)
    : supabase.from("campaigns").insert(payload);
  const { data, error } = await query.select("id").single();
  if (error || !data) redirect(`${PATH}?result=error`);

  revalidatePath(PATH);
  revalidatePath("/protected/campaigns");
  revalidatePath("/protected");
  redirect(`${PATH}?result=success`);
}

async function verifyFundingRecord(formData: FormData) {
  "use server";
  const { user } = await requireAdmin();
  const adminClient = createAdminClient();
  const recordId = String(formData.get("record_id") ?? "");
  const note = String(formData.get("verification_note") ?? "").trim();

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(recordId) || note.length < 20 || note.length > 1000) {
    redirect(`${PATH}?result=verification_invalid`);
  }

  const { error } = await adminClient.rpc("verify_campaign_funding_record", {
    p_record_id: recordId,
    p_admin_id: user.id,
    p_note: note || null
  });
  if (error) redirect(`${PATH}?result=verification_error`);

  revalidatePath(PATH);
  revalidatePath("/protected/campaigns");
  redirect(`${PATH}?result=verified`);
}

async function rejectFundingRecord(formData: FormData) {
  "use server";
  const { user } = await requireAdmin();
  const adminClient = createAdminClient();
  const recordId = String(formData.get("record_id") ?? "");
  const note = String(formData.get("rejection_note") ?? "").trim();

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(recordId) || note.length < 3 || note.length > 1000) {
    redirect(`${PATH}?result=rejection_invalid`);
  }

  const { error } = await adminClient.rpc("reject_campaign_funding_record", {
    p_record_id: recordId,
    p_admin_id: user.id,
    p_note: note
  });
  if (error) redirect(`${PATH}?result=rejection_error`);

  revalidatePath(PATH);
  redirect(`${PATH}?result=rejected`);
}

async function submitFundingEvidence(formData: FormData) {
  "use server";
  const { supabase, user } = await requireAdmin();
  const campaignId = String(formData.get("campaign_id") ?? "");
  const rawAmount = String(formData.get("amount") ?? "").trim();
  const amount = Number(rawAmount);
  const paymentReference = String(formData.get("payment_reference") ?? "").trim();
  const evidenceFile = formData.get("evidence_file");

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(campaignId) ||
      !/^\d+(\.\d{1,2})?$/.test(rawAmount) || !Number.isFinite(amount) ||
      amount <= 0 || amount > 10000000 ||
      paymentReference.length < 6 || paymentReference.length > 200 || ["nulla", "test", "prova", "demo", "n/a", "na"].includes(paymentReference.toLowerCase()) ||
      !(evidenceFile instanceof File) || evidenceFile.size <= 0 || evidenceFile.size > 10 * 1024 * 1024 ||
      !["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(evidenceFile.type)) {
    redirect(`${PATH}?result=funding_invalid`);
  }

  const { data: campaign, error: campaignError } = await supabase
    .from("campaigns").select("id,budget_total,budget_funded").eq("id", campaignId).maybeSingle();
  if (campaignError || !campaign || campaign.budget_funded || !campaign.budget_total || amount < Number(campaign.budget_total)) {
    redirect(`${PATH}?result=funding_amount`);
  }

  const extension = evidenceFile.name.split(".").pop()?.toLowerCase() || "bin";
  const safeExtension = ["pdf", "jpg", "jpeg", "png", "webp"].includes(extension) ? extension : "bin";
  const evidencePath = `${campaignId}/${crypto.randomUUID()}.${safeExtension}`;
  const { error: uploadError } = await supabase.storage
    .from("campaign-funding-evidence")
    .upload(evidencePath, await evidenceFile.arrayBuffer(), {
      contentType: evidenceFile.type,
      cacheControl: "3600",
      upsert: false
    });
  if (uploadError) redirect(`${PATH}?result=funding_upload_error`);

  const { error } = await supabase.from("campaign_funding_records").insert({
    campaign_id: campaignId,
    amount,
    payment_reference: paymentReference,
    evidence_path: evidencePath,
    submitted_by: user.id,
    status: "pending_verification"
  });
  if (error) {
    await supabase.storage.from("campaign-funding-evidence").remove([evidencePath]);
    redirect(`${PATH}?result=funding_error`);
  }

  revalidatePath(PATH);
  redirect(`${PATH}?result=funding_submitted`);
}

const field = "w-full rounded-xl border border-[#d9b568]/30 bg-[#08090d] p-3 text-white";
const button = "w-full rounded-xl bg-[#d9b568] p-3 font-bold text-black";

type Campaign = {
  id: string; title: string; description: string | null; platform: string;
  reward: number; status: string; budget_total: number | null;
  max_participants: number | null; slots_filled: number; budget_funded: boolean;
  campaign_rules: string | null;
  funding_reference: string | null;
};

type FundingRecord = {
  id: string; amount: number; payment_reference: string; evidence_url: string | null; evidence_path: string | null; evidence_signed_url?: string | null;
  status: string; submitted_at: string; verification_note: string | null;
  submitted_by: string; verified_by: string | null; verified_at: string | null;
};

function CampaignForm({ campaign }: { campaign?: Campaign }) {
  const canActivate = campaign?.budget_funded === true;
  return (
    <form action={saveCampaign} className="space-y-4">
      {campaign && <input type="hidden" name="id" value={campaign.id} />}
      <label className="block">Titolo<input name="title" required maxLength={200} defaultValue={campaign?.title ?? ""} className={field} /></label>
      <label className="block">Descrizione<textarea name="description" rows={4} maxLength={5000} defaultValue={campaign?.description ?? ""} className={field} /></label>
      <label className="block">Piattaforma<select name="platform" defaultValue={campaign?.platform ?? "Instagram"} className={field}>{platforms.map((p) => <option key={p} value={p}>{p}</option>)}</select></label>
      <label className="block">Ricompensa prevista (€)<input name="reward" type="number" min="0" max="100000" step="0.01" required defaultValue={campaign?.reward ?? 0} className={field} /></label>
      <label className="block">Budget massimo (€)<input name="budget_total" type="number" min="0.01" max="10000000" step="0.01" required defaultValue={campaign?.budget_total ?? ""} className={field} /></label>
      <label className="block">Numero massimo partecipanti<input name="max_participants" type="number" min="1" max="100000" step="1" required defaultValue={campaign?.max_participants ?? ""} className={field} /></label>
      <label className="block">Regole della campagna<textarea name="campaign_rules" rows={4} minLength={10} maxLength={5000} required defaultValue={campaign?.campaign_rules ?? ""} className={field} /></label>
      <p className="text-sm text-yellow-300">Il budget deve coprire tutte le ricompense previste. La campagna viene salvata in attesa e non può essere attivata senza verifica del finanziamento.</p>
      <label className="block">Stato campagna<select name="status" defaultValue={campaign?.status ?? "pending"} className={field}>
        <option value="pending">In attesa</option>
        <option value="active" disabled={!canActivate}>Attiva{!canActivate ? " — finanziamento non verificato" : ""}</option>
        <option value="inactive">Disattivata</option>
      </select></label>
      {!canActivate && <p className="text-sm text-yellow-300">L'attivazione resta bloccata finché il finanziamento non viene verificato.</p>}
      <button type="submit" className={button}>{campaign ? "SALVA MODIFICHE" : "CREA CAMPAGNA"}</button>
    </form>
  );
}

export default async function AdminCampaignsPage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  await connection();
  const { supabase } = await requireAdmin();
  const { result } = await searchParams;

  const { data: campaigns, error } = await supabase.from("campaigns")
    .select("id,title,description,platform,reward,status,budget_total,max_participants,slots_filled,budget_funded,funding_reference,campaign_rules")
    .order("created_at", { ascending: false });

  const campaignIds = (campaigns ?? []).map((c) => c.id);
  const { data: fundingRecords } = campaignIds.length
    ? await supabase.from("campaign_funding_records")
        .select("id,campaign_id,amount,payment_reference,evidence_url,evidence_path,status,submitted_at,verification_note,submitted_by,verified_by,verified_at")
        .in("campaign_id", campaignIds).order("submitted_at", { ascending: false })
    : { data: [] as (FundingRecord & { campaign_id: string })[] };

  const recordsWithSignedUrls = await Promise.all((fundingRecords ?? []).map(async (record) => {
    if (!record.evidence_path) return { ...record, evidence_signed_url: null };
    const { data } = await supabase.storage.from("campaign-funding-evidence")
      .createSignedUrl(record.evidence_path, 300);
    return { ...record, evidence_signed_url: data?.signedUrl ?? null };
  }));

  const resultMessages: Record<string, { text: string; tone: string }> = {
    success: { text: "Campagna salvata con successo.", tone: "text-green-300 bg-green-950" },
    error: { text: "Salvataggio non riuscito.", tone: "text-red-200 bg-red-950" },
    invalid: { text: "Controlla i dati inseriti.", tone: "text-red-200 bg-red-950" },
    funding_required: { text: "Attivazione rifiutata: il finanziamento non è verificato.", tone: "text-yellow-200 bg-yellow-950" },
    funding_invalid: { text: "Dati non validi. Carica PDF, JPG, PNG o WEBP fino a 10 MB e inserisci un riferimento reale (non test/demo).", tone: "text-red-200 bg-red-950" },
    funding_amount: { text: "La prova deve coprire almeno l'intero budget della campagna non ancora finanziata.", tone: "text-yellow-200 bg-yellow-950" },
    funding_error: { text: "Non è stato possibile registrare la prova del finanziamento.", tone: "text-red-200 bg-red-950" },
    funding_upload_error: { text: "Caricamento non riuscito. Verifica formato, dimensione e riprova.", tone: "text-red-200 bg-red-950" },
    funding_submitted: { text: "Documentazione registrata. Stato: in attesa di verifica amministrativa. La campagna non è stata attivata.", tone: "text-green-300 bg-green-950" },
    verification_invalid: { text: "Inserisci una nota di verifica dettagliata (almeno 20 caratteri).", tone: "text-red-200 bg-red-950" },
    verification_error: { text: "Verifica non completata. Controlla che il documento sia ancora in attesa e che il budget non sia già finanziato.", tone: "text-red-200 bg-red-950" },
    verified: { text: "Finanziamento verificato e registrato. La campagna resta comunque in attesa: l'attivazione è un passaggio separato.", tone: "text-green-300 bg-green-950" },
    rejection_invalid: { text: "Inserisci una motivazione di almeno 3 caratteri.", tone: "text-red-200 bg-red-950" },
    rejection_error: { text: "Rifiuto non completato: la documentazione potrebbe non essere più in attesa.", tone: "text-red-200 bg-red-950" },
    rejected: { text: "Documentazione rifiutata. Il budget resta non finanziato e la campagna non è attivabile.", tone: "text-yellow-200 bg-yellow-950" }
  };

  return (
    <main className="min-h-screen bg-[#08090d] px-5 py-10 text-white">
      <div className="mx-auto max-w-6xl">
        <Link href="/protected/admin" className="mb-8 inline-flex items-center gap-2 text-[#d9b568]"><ArrowLeft size={20} /> Torna al pannello Admin</Link>
        <p className="tracking-[0.3em] text-[#d9b568]">VIRAL CASH GLOBAL</p>
        <h1 className="my-5 text-4xl font-bold">GESTIONE <span className="text-[#d9b568]">CAMPAGNE</span></h1>
        <p className="mb-8 text-gray-400">Admin Campaign Management</p>

        {result && resultMessages[result] && <p className={`mb-6 rounded-xl p-4 ${resultMessages[result].tone}`}>{resultMessages[result].text}</p>}

        <section className="mb-8 rounded-2xl border border-[#d9b568]/30 bg-[#11141b] p-6">
          <Megaphone className="mb-4 text-[#d9b568]" size={32} />
          <h2 className="mb-5 text-2xl font-bold text-[#d9b568]">NUOVA CAMPAGNA</h2>
          <CampaignForm />
        </section>

        {error ? <p className="text-red-400">Impossibile caricare le campagne.</p> : <>
          <div className="mb-8 rounded-2xl border border-[#d9b568]/30 bg-[#11141b] p-6"><p className="text-[#d9b568]">TOTALE CAMPAGNE</p><p className="mt-3 text-4xl font-bold">{campaigns?.length ?? 0}</p></div>
          <section className="grid gap-6 md:grid-cols-2">
            {campaigns?.map((campaign) => {
              const records = recordsWithSignedUrls.filter((r) => r.campaign_id === campaign.id) as FundingRecord[];
              return (
                <article key={campaign.id} className="rounded-2xl border border-[#d9b568]/30 bg-[#11141b] p-6">
                  <h2 className="mb-5 text-xl font-bold text-[#d9b568]">{campaign.title}</h2>
                  {campaign.budget_total !== null && <div className="mb-5 rounded-xl border border-[#d9b568]/20 bg-[#08090d] p-4 text-sm">
                    <p>Budget massimo: <strong>€ {Number(campaign.budget_total).toFixed(2)}</strong></p>
                    <p>Posti approvati: <strong>{campaign.slots_filled}/{campaign.max_participants ?? "—"}</strong></p>
                    <p>Budget finanziato: <strong className={campaign.budget_funded ? "text-green-400" : "text-yellow-400"}>{campaign.budget_funded ? "SÌ" : "NO"}</strong></p>
                    {campaign.funding_reference && <p className="mt-1 break-all text-gray-400">Riferimento: {campaign.funding_reference}</p>}
                    {!campaign.budget_funded && <p className="mt-2 text-yellow-300">Non attivabile: il budget di {Number(campaign.budget_total).toFixed(2)} € non risulta finanziato.</p>}
                  </div>}

                  {!campaign.budget_funded && campaign.budget_total !== null && <section className="mb-5 rounded-xl border border-[#d9b568]/20 bg-[#08090d] p-4">
                    <div className="mb-3 flex items-center gap-2 text-[#d9b568]"><FileText size={18} /><h3 className="font-semibold">REGISTRA PROVA DEL FINANZIAMENTO</h3></div>
                    <p className="mb-3 text-xs text-gray-400">Inserisci i dati della transazione e un link HTTPS alla ricevuta. La registrazione non certifica il pagamento e non attiva la campagna.</p>
                    <form action={submitFundingEvidence} encType="multipart/form-data" className="space-y-3">
                      <input type="hidden" name="campaign_id" value={campaign.id} />
                      <label className="block text-sm">Importo ricevuto (€)<input name="amount" type="number" min={Number(campaign.budget_total)} step="0.01" required className={field} /></label>
                      <label className="block text-sm">Riferimento pagamento<input name="payment_reference" required minLength={3} maxLength={200} className={field} placeholder="ID bonifico / transazione" /></label>
                      <label className="block text-sm">Carica ricevuta (PDF, JPG, PNG o WEBP — max 10 MB)<input name="evidence_file" type="file" required accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" className={field} /></label>
                      <button type="submit" className={button}>REGISTRA DOCUMENTAZIONE</button>
                    </form>
                  </section>}

                  {records.length > 0 && <section className="mb-5 rounded-xl border border-[#d9b568]/20 p-4">
                    <h3 className="mb-3 font-semibold text-[#d9b568]">DOCUMENTAZIONE FINANZIAMENTO</h3>
                    <div className="space-y-3">{records.map((record) => <div key={record.id} className="rounded-lg bg-[#08090d] p-3 text-sm">
                      <p>Importo dichiarato: <strong>€ {Number(record.amount).toFixed(2)}</strong></p>
                      <p className="break-all">Riferimento: {record.payment_reference}</p>
                      <p className="text-xs text-gray-400">Registrata: {new Date(record.submitted_at).toLocaleString("it-IT", { dateStyle: "medium", timeStyle: "short" })}</p>
                      <p className="break-all text-xs text-gray-500">Inserita dall'amministratore: {record.submitted_by}</p>
                      <p>Stato: <strong className={record.status === "verified" ? "text-green-400" : record.status === "rejected" ? "text-red-400" : "text-yellow-300"}>{record.status === "pending_verification" ? "In attesa di verifica" : record.status === "verified" ? "Verificato" : "Rifiutato"}</strong></p>
                      {record.evidence_signed_url ? <a href={record.evidence_signed_url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-[#d9b568] underline">Apri ricevuta privata (link valido 5 minuti)</a> : record.evidence_url ? <a href={record.evidence_url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-[#d9b568] underline">Apri ricevuta esterna</a> : <p className="text-red-300">Documento non disponibile</p>}
                      {record.verified_at && <p className="mt-2 text-xs text-gray-400">Esito registrato: {new Date(record.verified_at).toLocaleString("it-IT", { dateStyle: "medium", timeStyle: "short" })}</p>}
                      {record.verified_by && <p className="break-all text-xs text-gray-500">Operazione eseguita dall'amministratore: {record.verified_by}</p>}
                      {record.verification_note && <p className="mt-1 text-gray-400">{record.verification_note}</p>}
                      {record.status === "pending_verification" && <><form action={verifyFundingRecord} className="mt-3 space-y-2 border-t border-white/10 pt-3">
                        <input type="hidden" name="record_id" value={record.id} />
                        <label className="block text-xs text-gray-300">Nota verifica obbligatoria (minimo 20 caratteri)<input name="verification_note" required minLength={20} maxLength={1000} className={field} placeholder="Indica dove e come hai verificato l'accredito reale" /></label>
                        <p className="text-xs text-yellow-300">Conferma solo dopo aver verificato l'accredito reale sul conto o presso il gestore del pagamento. Aprire la ricevuta non basta.</p>
                        <button type="submit" className={button}>CONFERMA FINANZIAMENTO VERIFICATO</button>
                      </form>
                      <form action={rejectFundingRecord} className="mt-3 space-y-2">
                        <input type="hidden" name="record_id" value={record.id} />
                        <label className="block text-xs text-gray-300">Motivo del rifiuto (obbligatorio)<input name="rejection_note" required minLength={3} maxLength={1000} className={field} placeholder="Es. accredito non trovato / importo non corretto" /></label>
                        <button type="submit" className="w-full rounded-xl border border-red-500/50 p-3 font-bold text-red-300">RIFIUTA DOCUMENTAZIONE</button>
                      </form></>}
                    </div>)}</div>
                  </section>}

                  <CampaignForm campaign={campaign} />
                </article>
              );
            })}
          </section>
        </>}
        <footer className="mt-12 text-center text-sm text-gray-500">VIRAL CASH GLOBAL © 2026 — ADMIN CONTROL CENTER</footer>
      </div>
    </main>
  );
}
