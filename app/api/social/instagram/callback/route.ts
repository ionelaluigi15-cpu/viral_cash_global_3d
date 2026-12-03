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
    const target = redirectUri ? new URL("/protected/social", redirectUri) : new URL("/protected/social", request.url);
    target.searchParams.set("instagram", status);
    const response = NextResponse.redirect(target);
    for (const name of ["instagram_oauth_state", "instagram_oauth_user"]) {
      response.cookies.set(name, "", { path: "/", maxAge: 0, httpOnly: true, secure: true, sameSite: "lax" });
    }
    response.headers.set("Cache-Control", "no-store");
    return response;
  };

  if (!redirectUri) return NextResponse.json({ error: "Manca INSTAGRAM_REDIRECT_URI." }, { status: 503 });

  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return finish("login_required");

    const code = request.nextUrl.searchParams.get("code");
    const state = request.nextUrl.searchParams.get("state");
    const savedState = request.cookies.get("instagram_oauth_state")?.value;
    const savedUser = request.cookies.get("instagram_oauth_user")?.value;
    if (request.nextUrl.searchParams.has("error")) return finish("authorization_denied");
    if (!code || !state || !savedState || savedUser !== user.id) return finish("invalid_session");

    const received = Buffer.from(state);
    const expected = Buffer.from(savedState);
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
      console.warn("Instagram OAuth state mismatch", { hasState: Boolean(state), hasSavedState: Boolean(savedState), stateLength: received.length, savedStateLength: expected.length, sameUser: savedUser === user.id });
      return finish("invalid_state");
    }

    const appId = process.env.META_APP_ID || "1617040183476736";
    const appSecret = process.env.META_APP_SECRET;
    const encryptionKey = process.env.SOCIAL_TOKEN_ENCRYPTION_KEY || process.env.YOUTUBE_TOKEN_ENCRYPTION_KEY;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!appSecret || !encryptionKey || !supabaseUrl || !serviceRoleKey) return finish("configuration_error");

    const tokenUrl = new URL("https://graph.facebook.com/v27.0/oauth/access_token");
    tokenUrl.searchParams.set("client_id", appId);
    tokenUrl.searchParams.set("client_secret", appSecret);
    tokenUrl.searchParams.set("redirect_uri", redirectUri);
    tokenUrl.searchParams.set("code", code);
    const tokenResponse = await fetch(tokenUrl, { cache: "no-store" });
    const tokenPayload = await tokenResponse.json().catch(() => null);
    if (!tokenResponse.ok || !tokenPayload?.access_token) {
      console.error("Meta Unified Login code exchange failed", { status: tokenResponse.status, code: tokenPayload?.error?.code, subcode: tokenPayload?.error?.error_subcode, type: tokenPayload?.error?.type, message: tokenPayload?.error?.message, fbtrace_id: tokenPayload?.error?.fbtrace_id });
      return finish("token_exchange_error");
    }

    const accountsUrl = new URL("https://graph.facebook.com/v27.0/me/assigned_instagram_accounts");
    accountsUrl.searchParams.set("fields", "id,username");
    accountsUrl.searchParams.set("access_token", tokenPayload.access_token);
    const accountsResponse = await fetch(accountsUrl, { cache: "no-store" });
    const accountsPayload = await accountsResponse.json().catch(() => null);
    if (!accountsResponse.ok || !Array.isArray(accountsPayload?.data) || accountsPayload.data.length === 0) {
      console.error("Meta assigned Instagram accounts lookup failed", { status: accountsResponse.status, code: accountsPayload?.error?.code });
      return finish("instagram_account_not_found");
    }

    const ig = accountsPayload.data[0];
    if (!ig?.id) return finish("profile_error");

    const metaUserUrl = new URL("https://graph.facebook.com/v27.0/me");
    metaUserUrl.searchParams.set("fields", "id");
    metaUserUrl.searchParams.set("access_token", tokenPayload.access_token);
    const metaUserResponse = await fetch(metaUserUrl, { cache: "no-store" });
    const metaUserPayload = await metaUserResponse.json().catch(() => null);
    if (!metaUserResponse.ok || !metaUserPayload?.id) {
      console.error("Meta app-scoped user ID lookup failed", { status: metaUserResponse.status, code: metaUserPayload?.error?.code });
      return finish("profile_error");
    }
    const admin = createAdminClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { error: tokenError } = await admin.from("social_oauth_tokens").upsert({
      user_id: user.id,
      platform: "instagram",
      encrypted_access_token: encryptSocialToken(tokenPayload.access_token),
      encrypted_refresh_token: null,
      token_type: tokenPayload.token_type || "bearer",
      scope: null,
      expires_at: tokenPayload.expires_in ? new Date(Date.now() + Number(tokenPayload.expires_in) * 1000).toISOString() : null,
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id,platform" });
    if (tokenError) {
      console.error("Instagram token save failed", { code: tokenError.code });
      return finish("database_error");
    }

    const { error: accountError } = await admin.from("social_accounts").upsert({
      user_id: user.id,
      platform: "Instagram",
      username: ig.username || "Account Instagram",
      provider_account_id: String(ig.id),
      meta_user_id: String(metaUserPayload.id),
      status: "connected",
    }, { onConflict: "user_id,platform" });
    if (accountError) {
      console.error("Instagram account save failed", { code: accountError.code });
      return finish("database_error");
    }
    return finish("connected");
  } catch (error) {
    console.error("Instagram Unified Login callback failed", error instanceof Error ? error.message : "unknown");
    return finish("unexpected_error");
  }
}
