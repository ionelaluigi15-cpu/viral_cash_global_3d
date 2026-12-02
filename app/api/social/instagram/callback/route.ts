import { createClient as createAdminClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { encryptSocialToken } from "@/lib/social-token-crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const redirectUri = process.env.INSTAGRAM_REDIRECT_URI;
  const finish = (status: string) => {
    const base = redirectUri ? new URL("/protected/social", redirectUri) : new URL("/protected/social", request.url);
    base.searchParams.set("instagram", status);
    const response = NextResponse.redirect(base);
    for (const name of ["instagram_oauth_state", "instagram_oauth_user"]) {
      response.cookies.set(name, "", {
        path: "/api/social/instagram",
        maxAge: 0,
        httpOnly: true,
        secure: true,
        sameSite: "lax",
      });
    }
    response.headers.set("Cache-Control", "no-store");
    return response;
  };

  if (!redirectUri) return NextResponse.json({ error: "INSTAGRAM_REDIRECT_URI mancante." }, { status: 503 });

  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return finish("login_required");

    const code = request.nextUrl.searchParams.get("code")?.replace(/#_$/, "");
    const state = request.nextUrl.searchParams.get("state");
    const savedState = request.cookies.get("instagram_oauth_state")?.value;
    const savedUser = request.cookies.get("instagram_oauth_user")?.value;

    if (!code || !state || !savedState || savedUser !== user.id) return finish("invalid_session");
    const received = Buffer.from(state);
    const expected = Buffer.from(savedState);
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) return finish("invalid_state");
    if (request.nextUrl.searchParams.has("error")) return finish("authorization_denied");

    const clientId = process.env.INSTAGRAM_CLIENT_ID;
    const clientSecret = process.env.INSTAGRAM_CLIENT_SECRET;
    const encryptionKey = process.env.SOCIAL_TOKEN_ENCRYPTION_KEY;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!clientId || !clientSecret || !encryptionKey || !supabaseUrl || !serviceRoleKey) {
      return finish("configuration_error");
    }

    const form = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
      code,
    });
    const shortResponse = await fetch("https://api.instagram.com/oauth/access_token", {
      method: "POST",
      body: form,
      cache: "no-store",
    });
    const shortPayload = await shortResponse.json().catch(() => null);
    if (!shortResponse.ok || !shortPayload?.access_token) {
      console.error("Instagram authorization-code exchange failed", { status: shortResponse.status });
      return finish("token_exchange_error");
    }

    const longUrl = new URL("https://graph.instagram.com/access_token");
    longUrl.searchParams.set("grant_type", "ig_exchange_token");
    longUrl.searchParams.set("client_secret", clientSecret);
    longUrl.searchParams.set("access_token", shortPayload.access_token);
    const longResponse = await fetch(longUrl, { cache: "no-store" });
    const longPayload = await longResponse.json().catch(() => null);
    if (!longResponse.ok || !longPayload?.access_token) {
      console.error("Instagram long-lived token exchange failed", { status: longResponse.status });
      return finish("long_token_error");
    }

    const profileUrl = new URL("https://graph.instagram.com/v25.0/me");
    profileUrl.searchParams.set("fields", "user_id,username,account_type");
    profileUrl.searchParams.set("access_token", longPayload.access_token);
    const profileResponse = await fetch(profileUrl, { cache: "no-store" });
    const profile = await profileResponse.json().catch(() => null);
    if (!profileResponse.ok || !profile?.user_id || !profile?.username) {
      console.error("Instagram profile verification failed", { status: profileResponse.status });
      return finish("profile_error");
    }

    const admin = createAdminClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const encryptedToken = encryptSocialToken(longPayload.access_token);
    const expiresAt = new Date(Date.now() + Number(longPayload.expires_in ?? 5184000) * 1000).toISOString();
    const scopes = Array.isArray(shortPayload.permissions) ? shortPayload.permissions.join(",") : null;

    const { error: tokenError } = await admin.from("social_oauth_tokens").upsert({
      user_id: user.id,
      platform: "instagram",
      encrypted_access_token: encryptedToken,
      encrypted_refresh_token: null,
      token_type: "Bearer",
      scope: scopes,
      expires_at: expiresAt,
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id,platform" });
    if (tokenError) {
      console.error("Instagram token persistence failed", { code: tokenError.code });
      return finish("database_error");
    }

    const { error: accountError } = await admin.from("social_accounts").upsert({
      user_id: user.id,
      platform: "Instagram",
      username: profile.username,
      provider_account_id: String(profile.user_id),
      status: "connected",
    }, { onConflict: "user_id,platform" });
    if (accountError) {
      console.error("Instagram account persistence failed", { code: accountError.code });
      return finish("database_error");
    }

    return finish("connected");
  } catch (error) {
    console.error("Instagram OAuth callback failed", error instanceof Error ? error.message : "unknown");
    return finish("unexpected_error");
  }
}
