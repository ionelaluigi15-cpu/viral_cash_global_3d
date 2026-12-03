import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseMetaSignedRequest } from "@/lib/meta-signed-request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const form = await request.formData();
    const signedRequest = form.get("signed_request");
    if (typeof signedRequest !== "string" || !signedRequest) {
      return NextResponse.json({ error: "signed_request mancante." }, { status: 400 });
    }
    const { userId } = parseMetaSignedRequest(signedRequest);
    const admin = createAdminClient();
    const { data: account, error: lookupError } = await admin
      .from("social_accounts")
      .select("user_id, meta_user_id")
      .eq("meta_user_id", userId)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (account?.user_id) {
      const { error: tokenError } = await admin.from("social_oauth_tokens")
        .delete().eq("user_id", account.user_id).eq("platform", "instagram");
      if (tokenError) throw tokenError;
      const { error: accountError } = await admin.from("social_accounts")
        .delete().eq("user_id", account.user_id).ilike("platform", "Instagram");
      if (accountError) throw accountError;
    }
    return new NextResponse(null, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Meta deauthorization callback failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Richiesta Meta non valida o non elaborabile." }, { status: 400 });
  }
}
