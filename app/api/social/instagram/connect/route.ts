import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const META_APP_ID = process.env.META_APP_ID || "1617040183476736";
const META_CONFIG_ID = process.env.META_LOGIN_CONFIG_ID || "1661631908670058";

export async function GET(request: NextRequest) {
  const redirectUri = process.env.INSTAGRAM_REDIRECT_URI;
  if (!redirectUri) return NextResponse.json({ error: "Manca INSTAGRAM_REDIRECT_URI." }, { status: 503 });

  const callback = new URL(redirectUri);
  if (callback.protocol !== "https:" || callback.pathname !== "/api/social/instagram/callback") {
    return NextResponse.json({ error: "INSTAGRAM_REDIRECT_URI non valido." }, { status: 500 });
  }
  if (request.nextUrl.origin !== callback.origin) {
    const response = NextResponse.redirect(new URL("/api/social/instagram/connect", callback));
    response.headers.set("Cache-Control", "no-store");
    return response;
  }

  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return NextResponse.redirect(new URL("/auth/login", request.url));

  const state = randomBytes(32).toString("base64url");
  const authorizeUrl = new URL("https://www.facebook.com/dialog/oauth");
  authorizeUrl.searchParams.set("client_id", META_APP_ID);
  authorizeUrl.searchParams.set("config_id", META_CONFIG_ID);
  authorizeUrl.searchParams.set("display", "popup");
  authorizeUrl.searchParams.set("override_default_response_type", "true");
  authorizeUrl.searchParams.set("redirect_uri", redirectUri);
  authorizeUrl.searchParams.set("response_type", "code");
  authorizeUrl.searchParams.set("state", state);
  authorizeUrl.searchParams.set("prompt", "login");

  const response = NextResponse.redirect(authorizeUrl);
  const options = { httpOnly: true, secure: true, sameSite: "lax" as const, maxAge: 600, path: "/api/social/instagram" };
  response.cookies.set("instagram_oauth_state", state, options);
  response.cookies.set("instagram_oauth_user", user.id, options);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
