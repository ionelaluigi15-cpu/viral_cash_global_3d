import { createClient as createAdminClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  decryptSocialToken,
  encryptSocialToken,
} from "@/lib/social-token-crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return json({ error: "authentication_required" }, 401);
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const clientId = process.env.YOUTUBE_CLIENT_ID;
    const clientSecret = process.env.YOUTUBE_CLIENT_SECRET?.trim();

    if (!supabaseUrl || !serviceRoleKey || !clientId || !clientSecret) {
      return json({ error: "server_configuration_incomplete" }, 503);
    }

    const admin = createAdminClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: account, error: accountError } = await admin
      .from("social_accounts")
      .select("username, provider_account_id, status")
      .eq("user_id", user.id)
      .eq("platform", "YouTube")
      .eq("status", "connected")
      .maybeSingle();

    if (accountError) {
      console.error("YouTube analytics account lookup failed:", accountError.code);
      return json({ error: "account_lookup_failed" }, 500);
    }

    if (!account?.provider_account_id) {
      return json({ error: "youtube_account_not_connected" }, 404);
    }

    const { data: vault, error: vaultError } = await admin
      .from("social_oauth_tokens")
      .select(
        "encrypted_access_token, encrypted_refresh_token, expires_at, scope"
      )
      .eq("user_id", user.id)
      .eq("platform", "youtube")
      .maybeSingle();

    if (vaultError || !vault?.encrypted_refresh_token) {
      console.error("YouTube analytics token vault unavailable:", vaultError?.code);
      return json({ error: "youtube_reauthorization_required" }, 409);
    }

    let accessToken: string;
    const expiry = vault.expires_at ? new Date(vault.expires_at).getTime() : 0;
    const shouldRefresh = !vault.encrypted_access_token || expiry <= Date.now() + 90_000;

    if (shouldRefresh) {
      let refreshToken: string;
      try {
        refreshToken = decryptSocialToken(vault.encrypted_refresh_token);
      } catch {
        console.error("YouTube refresh token cannot be decrypted with the active encryption key.");
        return json({ error: "youtube_reauthorization_required" }, 409);
      }
      const refreshResponse = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          refresh_token: refreshToken,
          grant_type: "refresh_token",
        }),
        cache: "no-store",
      });

      const refreshed = await refreshResponse.json().catch(() => null);
      if (!refreshResponse.ok || !refreshed?.access_token) {
        console.error("YouTube access-token refresh rejected:", refreshed?.error ?? refreshResponse.status);
        return json({ error: "youtube_reauthorization_required" }, 409);
      }

      accessToken = refreshed.access_token;
      const nextRefreshToken = refreshed.refresh_token
        ? encryptSocialToken(refreshed.refresh_token)
        : vault.encrypted_refresh_token;
      const nextExpiry =
        typeof refreshed.expires_in === "number"
          ? new Date(Date.now() + refreshed.expires_in * 1000).toISOString()
          : null;

      const { error: updateError } = await admin
        .from("social_oauth_tokens")
        .update({
          encrypted_access_token: encryptSocialToken(accessToken),
          encrypted_refresh_token: nextRefreshToken,
          token_type: refreshed.token_type ?? "Bearer",
          scope: refreshed.scope ?? vault.scope,
          expires_at: nextExpiry,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", user.id)
        .eq("platform", "youtube");

      if (updateError) {
        console.error("YouTube refreshed token persistence failed:", updateError.code);
        return json({ error: "token_persistence_failed" }, 500);
      }
    } else {
      try {
        accessToken = decryptSocialToken(vault.encrypted_access_token);
      } catch {
        console.error("YouTube access token cannot be decrypted with the active encryption key.");
        return json({ error: "youtube_reauthorization_required" }, 409);
      }
    }

    const channelResponse = await fetch(
      "https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&mine=true",
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      }
    );

    const channelPayload = await channelResponse.json().catch(() => null);
    if (!channelResponse.ok) {
      console.error("YouTube channel statistics request failed:", channelPayload?.error?.code ?? channelResponse.status);
      return json({ error: "youtube_api_request_failed" }, channelResponse.status === 401 ? 409 : 502);
    }

    const channel = channelPayload?.items?.[0];
    if (!channel?.id || channel.id !== account.provider_account_id) {
      return json({ error: "youtube_channel_mismatch" }, 409);
    }

    // YouTube Analytics reports are delayed; query a closed 28-day window
    // ending three days ago to avoid asking for unprocessed daily data.
    const analyticsEnd = new Date();
    analyticsEnd.setUTCDate(analyticsEnd.getUTCDate() - 3);
    const analyticsStart = new Date(analyticsEnd);
    analyticsStart.setUTCDate(analyticsStart.getUTCDate() - 27);
    const toDate = (date: Date) => date.toISOString().slice(0, 10);
    const analyticsUrl = new URL("https://youtubeanalytics.googleapis.com/v2/reports");
    analyticsUrl.search = new URLSearchParams({
      ids: "channel==MINE",
      startDate: toDate(analyticsStart),
      endDate: toDate(analyticsEnd),
      metrics: "views,estimatedMinutesWatched,averageViewDuration,subscribersGained,subscribersLost",
    }).toString();

    let analyticsRequestStatus: number | null = null;
    let analyticsRows: unknown[] = [];
    let analyticsHeaders: string[] = [];
    let analyticsError: string | null = null;
    const analyticsResponse = await fetch(analyticsUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    analyticsRequestStatus = analyticsResponse.status;
    const analyticsPayload = await analyticsResponse.json().catch(() => null);
    if (analyticsResponse.ok) {
      analyticsHeaders = (analyticsPayload?.columnHeaders ?? []).map(
        (header: { name?: string }) => String(header.name ?? "")
      );
      analyticsRows = Array.isArray(analyticsPayload?.rows) ? analyticsPayload.rows : [];
    } else {
      analyticsError =
        analyticsPayload?.error?.errors?.[0]?.reason ??
        analyticsPayload?.error?.status ??
        "analytics_unavailable";
      console.warn("YouTube Analytics report unavailable:", {
        status: analyticsResponse.status,
        reason: analyticsError,
      });
    }

    const uploadsPlaylistId = channel.contentDetails?.relatedPlaylists?.uploads;
    let playlistItemCount = 0;
    let playlistRequestStatus = uploadsPlaylistId ? 0 : null;
    let videosRequestStatus: number | null = null;
    let videosReturnedCount = 0;
    let topVideos: Array<{
      id: string;
      title: string;
      thumbnail: string | null;
      publishedAt: string | null;
      views: number;
      likes: number;
      comments: number;
    }> = [];

    if (uploadsPlaylistId) {
      const playlistResponse = await fetch(
        `https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&playlistId=${encodeURIComponent(uploadsPlaylistId)}&maxResults=10`,
        { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" }
      );
      playlistRequestStatus = playlistResponse.status;
      const playlistPayload = await playlistResponse.json().catch(() => null);

      if (playlistResponse.ok) {
        playlistItemCount = Array.isArray(playlistPayload?.items) ? playlistPayload.items.length : 0;
        const videoIds = (playlistPayload?.items ?? [])
          .map((item: { contentDetails?: { videoId?: string } }) => item.contentDetails?.videoId)
          .filter((id: unknown): id is string => typeof id === "string");

        if (videoIds.length) {
          const videosResponse = await fetch(
            `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${videoIds.join(",")}`,
            { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" }
          );
          videosRequestStatus = videosResponse.status;
          const videosPayload = await videosResponse.json().catch(() => null);

          if (videosResponse.ok) {
            videosReturnedCount = Array.isArray(videosPayload?.items) ? videosPayload.items.length : 0;
            topVideos = (videosPayload?.items ?? [])
              .map((video: any) => ({
                id: video.id,
                title: video.snippet?.title ?? "Video senza titolo",
                thumbnail:
                  video.snippet?.thumbnails?.medium?.url ??
                  video.snippet?.thumbnails?.default?.url ??
                  null,
                publishedAt: video.snippet?.publishedAt ?? null,
                views: Number(video.statistics?.viewCount ?? 0),
                likes: Number(video.statistics?.likeCount ?? 0),
                comments: Number(video.statistics?.commentCount ?? 0),
              }))
              .sort((a: { views: number }, b: { views: number }) => b.views - a.views)
              .slice(0, 5);
          }
        }
      }
    }

    return json({
      platform: "YouTube",
      connected: true,
      channel: {
        id: channel.id,
        title: channel.snippet?.title ?? account.username,
        description: channel.snippet?.description ?? "",
        thumbnail:
          channel.snippet?.thumbnails?.medium?.url ??
          channel.snippet?.thumbnails?.default?.url ??
          null,
        subscribers: channel.statistics?.subscriberCount == null ? null : Number(channel.statistics.subscriberCount),
        views: channel.statistics?.viewCount == null ? null : Number(channel.statistics.viewCount),
        videoCount: channel.statistics?.videoCount == null ? null : Number(channel.statistics.videoCount),
        hiddenSubscriberCount: Boolean(channel.statistics?.hiddenSubscriberCount),
      },
      topVideos,
      diagnostics: {
        channelStatisticsPresent: Boolean(channel.statistics),
        uploadsPlaylistPresent: Boolean(uploadsPlaylistId),
        playlistRequestStatus,
        playlistItemCount,
        videosRequestStatus,
        videosReturnedCount,
        analyticsRequestStatus,
        analyticsRowsReturned: analyticsRows.length,
        analyticsError,
      },
      analytics: {
        startDate: toDate(analyticsStart),
        endDate: toDate(analyticsEnd),
        headers: analyticsHeaders,
        rows: analyticsRows,
      },
      fetchedAt: new Date().toISOString(),
      metricsNote:
        "Statistiche pubbliche del canale e dei video recenti. Le metriche private di YouTube Analytics richiedono lo scope yt-analytics.readonly.",
    });
  } catch (error) {
    console.error("YouTube analytics route failed:", {
      name: error instanceof Error ? error.name : "UnknownError",
      message: error instanceof Error ? error.message : "Non-Error exception",
    });
    return json({ error: "youtube_analytics_unavailable" }, 500);
  }
}
