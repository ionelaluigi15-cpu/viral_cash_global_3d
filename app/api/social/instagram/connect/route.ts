import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const redirectUri = process.env.INSTAGRAM_REDIRECT_URI;
  const clientId = process.env.INSTAGRAM_CLIENT_ID;

  if (!redirectUri || !clientId) {
    return NextResponse.json(
      { error: "Configurazione Instagram incompleta: verifica INSTAGRAM_CLIENT_ID e INSTAGRAM_REDIRECT_URI." },
      { status: 503 }
    );
  }

  const callback = new URL(redirectUri);
  if (callback.pathname !== "/api/social/instagram/callback" || callback.protocol !== "https:") {
    return NextResponse.json(
      { error: "INSTAGRAM_REDIRECT_URI non valido." },
      { status: 500 }
    );
  }

  if (request.nextUrl.origin !== callback.origin) {
    const canonical = NextResponse.redirect(new URL("/api/social/instagram/connect", callback));
    canonical.headers.set("Cache-Control", "no-store");
    return canonical;
  }

  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) {
    return NextResponse.redirect(new URL("/auth/login", request.url));
  }

  const state = randomBytes(32).toString("base64url");
  const authorizeUrl = new URL("https://www.instagram.com/oauth/authorize");
  authorizeUrl.searchParams.set("client_id", clientId);
  authorizeUrl.searchParams.set("redirect_uri", redirectUri);
  authorizeUrl.searchParams.set("response_type", "code");
  authorizeUrl.searchParams.set(
    "scope",
    "instagram_business_basic,instagram_business_content_publish"
  );
  authorizeUrl.searchParams.set("state", state);

  const response = NextResponse.redirect(authorizeUrl);
  const cookieOptions = {
    httpOnly: true,
    secure: true,
    sameSite: "lax" as const,
    maxAge: 600,
    path: "/api/social/instagram",
  };
  response.cookies.set("instagram_oauth_state", state, cookieOptions);
  response.cookies.set("instagram_oauth_user", user.id, cookieOptions);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
