import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptSocialToken } from "@/lib/social-token-crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GRAPH_VERSION = "v27.0";

function graphErrorMessage(code: number | undefined, subcode: number | undefined) {
  if (code === 190) return "Il token Instagram è scaduto o non è più valido. Ricollega Instagram.";
  if (code === 10 || code === 200) {
    return "Meta non ha concesso i permessi necessari per leggere le statistiche. Verifica instagram_manage_insights e instagram_basic nella configurazione Meta, poi ricollega il profilo.";
  }
  if (code === 100) return "Meta non rende disponibile una o più metriche richieste per questo account.";
  if (subcode === 460 || subcode === 467) return "La sessione Meta non è più valida. Ricollega Instagram.";
  return "Meta non ha restituito le statistiche. Riprova tra poco.";
}

async function graphGet(path: string, accessToken: string, params: Record<string, string> = {}) {
  const url = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/${path}`);
  url.searchParams.set("access_token", accessToken);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const response = await fetch(url, { cache: "no-store" });
  const payload = await response.json().catch(() => null);
  return { response, payload };
}

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Devi accedere a VIRAL CASH GLOBAL." }, { status: 401 });
    }

    const admin = createAdminClient();
    const [{ data: tokenRow, error: tokenError }, { data: account, error: accountError }] = await Promise.all([
      admin.from("social_oauth_tokens")
        .select("encrypted_access_token, expires_at")
        .eq("user_id", user.id)
        .eq("platform", "instagram")
        .maybeSingle(),
      admin.from("social_accounts")
        .select("provider_account_id, username, status")
        .eq("user_id", user.id)
        .ilike("platform", "Instagram")
        .maybeSingle(),
    ]);

    if (tokenError || accountError) {
      console.error("Instagram insights database lookup failed", { tokenCode: tokenError?.code, accountCode: accountError?.code });
      return NextResponse.json({ error: "Non è stato possibile leggere il collegamento Instagram." }, { status: 500 });
    }
    if (!tokenRow?.encrypted_access_token || !account?.provider_account_id || account.status !== "connected") {
      return NextResponse.json({ error: "Instagram non risulta collegato. Collega nuovamente il profilo." }, { status: 409 });
    }
    if (tokenRow.expires_at && new Date(tokenRow.expires_at).getTime() <= Date.now()) {
      return NextResponse.json({ error: "Il token Instagram è scaduto. Ricollega Instagram." }, { status: 401 });
    }

    let accessToken: string;
    try {
      accessToken = decryptSocialToken(tokenRow.encrypted_access_token);
    } catch (error) {
      console.error("Instagram token decryption failed", error instanceof Error ? error.message : "unknown");
      return NextResponse.json({ error: "Non è stato possibile decifrare il token Instagram. Verifica la chiave di cifratura e ricollega il profilo." }, { status: 500 });
    }

    const accountId = account.provider_account_id;
    const profileResult = await graphGet(accountId, accessToken, {
      fields: "id,username,followers_count,follows_count,media_count,profile_picture_url",
    });

    if (!profileResult.response.ok || profileResult.payload?.error) {
      const metaError = profileResult.payload?.error;
      console.warn("Instagram profile API request failed", { status: profileResult.response.status, code: metaError?.code, subcode: metaError?.error_subcode });
      return NextResponse.json({
        error: graphErrorMessage(metaError?.code, metaError?.error_subcode),
        code: metaError?.code ?? null,
      }, { status: profileResult.response.status === 401 ? 401 : 502 });
    }

    const until = Math.floor(Date.now() / 1000);
    const since = until - 7 * 24 * 60 * 60;
    const metricsResult = await graphGet(`${accountId}/insights`, accessToken, {
      metric: "reach,profile_views,total_interactions,accounts_engaged,views",
      period: "day",
      since: String(since),
      until: String(until),
    });

    if (!metricsResult.response.ok || metricsResult.payload?.error) {
      const metaError = metricsResult.payload?.error;
      console.warn("Instagram insights API request failed", { status: metricsResult.response.status, code: metaError?.code, subcode: metaError?.error_subcode });
      return NextResponse.json({
        error: graphErrorMessage(metaError?.code, metaError?.error_subcode),
        code: metaError?.code ?? null,
        profile: profileResult.payload,
      }, { status: metricsResult.response.status === 401 ? 401 : 502 });
    }

    const metrics: Record<string, { value: number | null; endTime: string | null }> = {};
    for (const item of metricsResult.payload?.data ?? []) {
      const values = Array.isArray(item.values) ? item.values : [];
      const latest = values.length ? values[values.length - 1] : null;
      const rawValue = latest?.value ?? item.total_value?.value ?? null;
      metrics[item.name] = {
        value: typeof rawValue === "number" ? rawValue : null,
        endTime: latest?.end_time ?? null,
      };
    }

    return NextResponse.json({
      profile: {
        username: profileResult.payload.username ?? account.username,
        followers: profileResult.payload.followers_count ?? null,
        following: profileResult.payload.follows_count ?? null,
        mediaCount: profileResult.payload.media_count ?? null,
        profilePictureUrl: profileResult.payload.profile_picture_url ?? null,
      },
      metrics,
      period: "Ultimo giorno disponibile negli ultimi 7 giorni",
      fetchedAt: new Date().toISOString(),
    }, {
      headers: {
        "Cache-Control": "no-store, max-age=0",
        "Pragma": "no-cache",
      },
    });
  } catch (error) {
    console.error("Instagram insights handler failed", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Errore interno durante il recupero delle statistiche Instagram." }, { status: 500 });
  }
}
