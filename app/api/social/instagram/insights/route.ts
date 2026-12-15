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
    return "Meta non ha concesso i permessi necessari per leggere le statistiche. Verifica instagram_manage_insights e instagram_basic, poi ricollega il profilo.";
  }
  if (code === 100) return "Meta non rende disponibile questa richiesta Insights per l'account collegato.";
  if (subcode === 460 || subcode === 467) return "La sessione Meta non è più valida. Ricollega Instagram.";
  return "Meta non ha restituito i dati del profilo. Riprova tra poco.";
}

async function graphGet(path: string, accessToken: string, params: Record<string, string> = {}) {
  const url = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/${path}`);
  url.searchParams.set("access_token", accessToken);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const response = await fetch(url, { cache: "no-store" });
  const payload = await response.json().catch(() => null);
  return { response, payload };
}

type MetricResult = { value: number | null; endTime: string | null };

async function readMetric(
  accountId: string,
  accessToken: string,
  metric: string,
  metricType?: "total_value",
): Promise<MetricResult> {
  // Meta requires metric_type=total_value for aggregate metrics.
  const params: Record<string, string> = { metric, period: "day" };
  if (metricType) params.metric_type = metricType;

  const { response, payload } = await graphGet(`${accountId}/insights`, accessToken, params);
  if (!response.ok || payload?.error) {
    // Keep diagnostic details from Meta (never log access tokens or full URLs).
    console.warn("Instagram insight metric unavailable", {
      metric,
      status: response.status,
      code: payload?.error?.code,
      subcode: payload?.error?.error_subcode,
      type: payload?.error?.type,
      message: payload?.error?.message,
      fbtraceId: payload?.error?.fbtrace_id,
    });
    return { value: null, endTime: null };
  }

  const item = (payload?.data ?? []).find((entry: { name?: string }) => entry.name === metric)
    ?? payload?.data?.[0];
  const values = Array.isArray(item?.values) ? item.values : [];
  const latest = values.length ? values[values.length - 1] : null;
  const rawValue = latest?.value ?? item?.total_value?.value ?? null;

  return {
    value: typeof rawValue === "number" ? rawValue : null,
    endTime: latest?.end_time ?? null,
  };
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
      console.warn("Instagram profile API request failed", {
        status: profileResult.response.status,
        code: metaError?.code,
        subcode: metaError?.error_subcode,
        type: metaError?.type,
        message: metaError?.message,
        userTitle: metaError?.error_user_title,
        userMessage: metaError?.error_user_msg,
        fbtraceId: metaError?.fbtrace_id,
      });
      return NextResponse.json({
        error: graphErrorMessage(metaError?.code, metaError?.error_subcode),
        code: metaError?.code ?? null,
      }, { status: profileResult.response.status === 401 ? 401 : 502 });
    }

    // Meta expects time-series metrics and total-value metrics to be queried
    // separately. A failure in one optional metric must not hide valid metrics.
    const [reach, accountsEngaged, totalInteractions, views] = await Promise.all([
      readMetric(accountId, accessToken, "reach"),
      readMetric(accountId, accessToken, "accounts_engaged", "total_value"),
      readMetric(accountId, accessToken, "total_interactions", "total_value"),
      readMetric(accountId, accessToken, "views", "total_value"),
    ]);

    const metrics: Record<string, MetricResult> = {
      reach,
      accounts_engaged: accountsEngaged,
      total_interactions: totalInteractions,
      views,
    };

    return NextResponse.json({
      profile: {
        username: profileResult.payload.username ?? account.username,
        followers: profileResult.payload.followers_count ?? null,
        following: profileResult.payload.follows_count ?? null,
        mediaCount: profileResult.payload.media_count ?? null,
        profilePictureUrl: profileResult.payload.profile_picture_url ?? null,
      },
      metrics,
      period: "Ultimo giorno disponibile restituito da Meta",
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
