import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const allowedStatuses = new Set(["processing", "rejected", "failed"]);

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Accesso richiesto." }, { status: 401 });
    }

    const { data: adminUser, error: adminError } = await supabase
      .from("admin_users")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (adminError || !adminUser) {
      return NextResponse.json({ error: "Permessi amministratore mancanti." }, { status: 403 });
    }

    const body: unknown = await request.json();
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Richiesta non valida." }, { status: 400 });
    }

    const payload = body as { requestId?: unknown; status?: unknown; note?: unknown };
    const requestId = typeof payload.requestId === "string" ? payload.requestId : "";
    const status = typeof payload.status === "string" ? payload.status : "";
    const note = typeof payload.note === "string" ? payload.note.trim() : "";

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
      return NextResponse.json({ error: "Identificativo richiesta non valido." }, { status: 400 });
    }
    if (!allowedStatuses.has(status)) {
      return NextResponse.json({ error: "Transizione di stato non consentita." }, { status: 400 });
    }
    if (note.length > 1000) {
      return NextResponse.json({ error: "La nota supera il limite di 1000 caratteri." }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data, error } = await admin.rpc("admin_review_withdrawal_request", {
      p_request_id: requestId,
      p_actor_user_id: user.id,
      p_to_status: status,
      p_note: note || null,
    });

    if (error) {
      const knownErrors: Record<string, { message: string; status: number }> = {
        invalid_status_transition: { message: "La richiesta è già stata modificata o la transizione non è consentita.", status: 409 },
        withdrawal_request_not_found: { message: "Richiesta di prelievo non trovata.", status: 404 },
        admin_required: { message: "Permessi amministratore mancanti.", status: 403 },
      };
      const match = Object.entries(knownErrors).find(([key]) => error.message.includes(key));
      return NextResponse.json(
        { error: match?.[1].message ?? "Impossibile aggiornare la richiesta." },
        { status: match?.[1].status ?? 400 },
      );
    }

    return NextResponse.json({
      ok: true,
      request: {
        id: data.id,
        status: data.status,
        admin_note: data.admin_note,
        updated_at: data.updated_at,
      },
    });
  } catch (error) {
    console.error("Admin withdrawal review failed", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Errore interno durante la revisione." }, { status: 500 });
  }
}
