import { createClient as createAdminClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { timingSafeEqual } from "node:crypto";
import { decryptSocialToken, encryptSocialToken } from "@/lib/social-token-crypto";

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

  try {
    const supabase = await createClient();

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

    const tokens = await tokenResponse.json();

    if (!tokens.access_token) {
      return finish("token_missing");
    }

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

    const channelData = await channelResponse.json();
    const channel = channelData.items?.[0];

    if (!channel?.id || !channel?.snippet?.title) {
      return finish("channel_not_found");
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
      return finish("database_configuration_error");
    }

    const admin = createAdminClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    });

    // Keep an existing refresh token when Google does not issue a new one.
    const { data: existingToken, error: existingTokenError } = await admin
      .from("social_oauth_tokens")
      .select("encrypted_refresh_token")
      .eq("user_id", user.id)
      .eq("platform", "youtube")
      .maybeSingle();

    if (existingTokenError) {
      console.error("YouTube existing token lookup failed", {
        code: existingTokenError.code,
      });
      return finish("database_error");
    }

    let encryptedAccessToken: string;
    let encryptedRefreshToken: string | null;

    try {
      encryptedAccessToken = encryptSocialToken(tokens.access_token);
      const refreshToken =
        typeof tokens.refresh_token === "string" && tokens.refresh_token.length > 0
          ? tokens.refresh_token
          : null;

      if (refreshToken) {
        // A newly issued Google refresh token replaces any token encrypted
        // with a previous key.
        encryptedRefreshToken = encryptSocialToken(refreshToken);
      } else if (existingToken?.encrypted_refresh_token) {
        // Preserve an old refresh token only if the active key can decrypt it.
        // Never mark the account connected with an unusable refresh token.
        try {
          decryptSocialToken(existingToken.encrypted_refresh_token);
          encryptedRefreshToken = existingToken.encrypted_refresh_token;
        } catch {
          console.warn("YouTube reconnect did not return a replacement refresh token; existing token is unreadable.");
          return finish("refresh_token_missing");
        }
      } else {
        console.warn("YouTube authorization did not return an offline refresh token.");
        return finish("refresh_token_missing");
      }
    } catch (error) {
      console.error("YouTube token encryption failed", {
        reason: error instanceof Error ? error.message : "unknown",
      });
      return finish("encryption_configuration_error");
    }

    const expiresAt =
      typeof tokens.expires_in === "number" && Number.isFinite(tokens.expires_in)
        ? new Date(Date.now() + tokens.expires_in * 1000).toISOString()
        : null;

    const { error: tokenSaveError } = await admin
      .from("social_oauth_tokens")
      .upsert(
        {
          user_id: user.id,
          platform: "youtube",
          encrypted_access_token: encryptedAccessToken,
          encrypted_refresh_token: encryptedRefreshToken,
          token_type: tokens.token_type || "Bearer",
          scope: typeof tokens.scope === "string" ? tokens.scope : null,
          expires_at: expiresAt,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,platform" }
      );

    if (tokenSaveError) {
      console.error("YouTube token save failed", {
        code: tokenSaveError.code,
      });
      return finish("token_storage_error");
    }

    const { error: accountSaveError } = await admin
      .from("social_accounts")
      .upsert(
        {
          user_id: user.id,
          platform: "YouTube",
          username: channel.snippet.title,
          provider_account_id: String(channel.id),
          status: "connected",
        },
        { onConflict: "user_id,platform" }
      );

    if (accountSaveError) {
      console.error("YouTube account save failed", {
        code: accountSaveError.code,
      });
      return finish("database_error");
    }

    return finish("connected");

  } catch {
    return finish("unexpected_error");
  }
}
