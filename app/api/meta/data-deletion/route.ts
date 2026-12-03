import { randomBytes } from "node:crypto";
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

    // Meta's app-scoped user ID is matched only when it is the stored provider account ID.
    // If no match exists, no unrelated VIRAL CASH GLOBAL account is touched.
    const { data: account, error: lookupError } = await admin
      .from("social_accounts")
      .select("user_id, provider_account_id")
      .eq("provider_account_id", userId)
      .maybeSingle();
    if (lookupError) throw lookupError;

    if (account?.user_id) {
      const userIdInApp = account.user_id;
      const { error: tokenError } = await admin.from("social_oauth_tokens")
        .delete().eq("user_id", userIdInApp).eq("platform", "instagram");
      if (tokenError) throw tokenError;
      const { error: accountError } = await admin.from("social_accounts")
        .delete().eq("user_id", userIdInApp).ilike("platform", "Instagram");
      if (accountError) throw accountError;
    }

    const confirmationCode = randomBytes(18).toString("hex");
    const statusUrl = new URL("/data-deletion", request.url);
    statusUrl.searchParams.set("confirmation_code", confirmationCode);
    return NextResponse.json({
      url: statusUrl.toString(),
      confirmation_code: confirmationCode,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Meta data deletion callback failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Richiesta Meta non valida o non elaborabile." }, { status: 400 });
  }
}
