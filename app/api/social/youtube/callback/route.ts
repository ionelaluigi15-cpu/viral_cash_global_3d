import { createClient as createAdminClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { timingSafeEqual } from "node:crypto";
import { encryptOAuthToken } from "@/lib/security/oauth-token-encryption";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const redirectUri = process.env.YOUTUBE_REDIRECT_URI;

  if (!redirectUri) {
    return NextResponse.json(
      { error: "Configurazione YouTube mancante" },
      { status: 503 }
    );
  }

  function finish(status: string) {
    const url = new URL("/protected/social", redirectUri);
    url.searchParams.set("youtube", status);

    const response = NextResponse.redirect(url);

    for (const name of [
      "youtube_oauth_state",
      "youtube_oauth_user",
      "youtube_oauth_verifier",
    ]) {
      response.cookies.set(name, "", {
        path: "/api/social/youtube",
        maxAge: 0,
        httpOnly: true,
        secure: true,
        sameSite: "lax",
      });
    }

    response.headers.set("Cache-Control", "no-store");

    return response;
  }

  let stage = "callback_start";

  try {
    stage = "create_supabase_session";
    const supabase = await createClient();

    stage = "verify_user_session";
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return finish("login_required");
    }

    const code = request.nextUrl.searchParams.get("code");
    const state = request.nextUrl.searchParams.get("state");

    const savedState = request.cookies.get(
      "youtube_oauth_state"
    )?.value;

    const savedUser = request.cookies.get(
      "youtube_oauth_user"
    )?.value;

    const verifier = request.cookies.get(
      "youtube_oauth_verifier"
    )?.value;

    if (
      !state ||
      !savedState ||
      !verifier ||
      savedUser !== user.id
    ) {
      return finish("invalid_session");
    }

    const received = Buffer.from(state);
    const expected = Buffer.from(savedState);

    if (
      received.length !== expected.length ||
      !timingSafeEqual(received, expected)
    ) {
      return finish("invalid_state");
    }

    if (request.nextUrl.searchParams.has("error")) {
      return finish("authorization_denied");
    }

    if (!code) {
      return finish("missing_code");
    }

    const clientId = process.env.YOUTUBE_CLIENT_ID;
    const configuredSecret = process.env.YOUTUBE_CLIENT_SECRET;
    const clientSecret = configuredSecret?.trim();

    if (!clientId || !clientSecret) {
      return finish("configuration_error");
    }

    stage = "exchange_google_authorization_code";
    const tokenResponse = await fetch(
      "https://oauth2.googleapis.com/token",
      {
        method: "POST",
        headers: {
          "Content-Type":
            "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
          code_verifier: verifier,
        }),
        cache: "no-store",
      }
    );

    if (!tokenResponse.ok) {
      const payload = await tokenResponse.json().catch(() => null);
      const reportedError = payload?.error;
      const knownErrors = [
        "invalid_client",
        "invalid_grant",
        "invalid_request",
        "unauthorized_client",
        "redirect_uri_mismatch",
        "unsupported_grant_type",
        "temporarily_unavailable",
      ];
      console.error("YouTube token exchange rejected", {
        status: tokenResponse.status,
        reason: knownErrors.includes(reportedError) ? reportedError : "unknown",
        ...(reportedError === "invalid_client" && {
          secretHadOuterWhitespace: configuredSecret !== clientSecret,
          secretHasInternalWhitespace: /\s/.test(clientSecret),
          secretHasWrappingQuote: /^["']|["']$/.test(clientSecret),
          secretHasMaskCharacters: /[*•…]/.test(clientSecret),
        }),
      });
      return finish("token_error");
    }

    stage = "parse_google_token_response";
    const tokens = await tokenResponse.json();

    if (!tokens.access_token) {
      return finish("token_missing");
    }

    stage = "fetch_youtube_channel";
    const channelResponse = await fetch(
      "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
      {
        headers: {
          Authorization: `Bearer ${tokens.access_token}`,
        },
        cache: "no-store",
      }
    );

    if (!channelResponse.ok) {
      return finish("channel_error");
    }

    stage = "parse_youtube_channel";
    const channelData = await channelResponse.json();
    const channel = channelData.items?.[0];

    if (!channel?.id || !channel?.snippet?.title) {
      return finish("channel_not_found");
    }

    const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL;

const serviceRoleKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  return finish("database_configuration_error");
}

stage = "create_supabase_admin_client";
const admin = createAdminClient(
  supabaseUrl,
  serviceRoleKey,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);

stage = "save_social_profile";
const { error: saveError } = await admin
  .from("social_accounts")
  .upsert(
    {
      user_id: user.id,
      platform: "YouTube",
      username: channel.snippet.title,
      provider_account_id: channel.id,
      status: "pending",
    },
    {
      onConflict: "user_id,platform",
    }
  );

if (saveError) {
  console.error("YouTube profile database error:", saveError.code);
  return finish("database_error");
}

stage = "read_existing_refresh_token";
const { data: previousTokens, error: previousTokenError } = await admin
  .from("social_oauth_tokens")
  .select("encrypted_refresh_token")
  .eq("user_id", user.id)
  .eq("platform", "youtube")
  .maybeSingle();

if (previousTokenError) {
  console.error("YouTube token vault read failed:", previousTokenError.code);
  return finish("token_storage_error");
}

stage = "encrypt_oauth_tokens";
const encryptedRefreshToken = tokens.refresh_token
  ? encryptOAuthToken(tokens.refresh_token)
  : previousTokens?.encrypted_refresh_token ?? null;

if (!encryptedRefreshToken) {
  // Google may omit refresh_token on subsequent grants. Do not mark the
  // account usable for background sync until a refresh token is available.
  console.error("YouTube OAuth response did not include a refresh token");
  return finish("refresh_token_missing");
}

const expiresAt =
  typeof tokens.expires_in === "number"
    ? new Date(Date.now() + tokens.expires_in * 1000).toISOString()
    : null;

stage = "save_encrypted_oauth_tokens";
const { error: tokenSaveError } = await admin
  .from("social_oauth_tokens")
  .upsert(
    {
      user_id: user.id,
      platform: "youtube",
      encrypted_access_token: encryptOAuthToken(tokens.access_token),
      encrypted_refresh_token: encryptedRefreshToken,
      token_type: tokens.token_type ?? null,
      scope: tokens.scope ?? null,
      expires_at: expiresAt,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,platform" }
  );

if (tokenSaveError) {
  console.error("YouTube token vault write failed:", tokenSaveError.code);
  return finish("token_storage_error");
}

stage = "activate_social_profile";
const { error: activateError } = await admin
  .from("social_accounts")
  .update({ status: "connected" })
  .eq("user_id", user.id)
  .eq("platform", "YouTube");

if (activateError) {
  console.error("YouTube profile activation failed:", activateError.code);
  return finish("database_error");
}

return finish("connected");

  } catch (error) {
    console.error("YouTube OAuth callback exception", {
      stage,
      name: error instanceof Error ? error.name : "UnknownError",
      message: error instanceof Error ? error.message : "Non-Error exception",
    });
    return finish("unexpected_error");
  }
}
