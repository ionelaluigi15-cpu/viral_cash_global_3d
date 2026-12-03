"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, Eye, Heart, RefreshCw, Users, Video } from "lucide-react";

type Metric = { value: number | null; endTime: string | null };
type InsightsResponse = {
  profile?: {
    username?: string | null;
    followers?: number | null;
    following?: number | null;
    mediaCount?: number | null;
  };
  metrics?: Record<string, Metric>;
  period?: string;
  fetchedAt?: string;
  error?: string;
};

function formatNumber(value: number | null | undefined) {
  return typeof value === "number"
    ? new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0 }).format(value)
    : "—";
}

const cards = [
  { key: "reach", label: "Copertura", icon: Users, description: "Account raggiunti" },
  { key: "total_interactions", label: "Interazioni", icon: Heart, description: "Interazioni totali" },
  { key: "accounts_engaged", label: "Account coinvolti", icon: Activity, description: "Account che hanno interagito" },
  { key: "views", label: "Visualizzazioni", icon: Video, description: "Visualizzazioni dei contenuti" },
] as const;

export default function InstagramInsightsPanel() {
  const [data, setData] = useState<InsightsResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState("");

  const loadInsights = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/social/instagram/insights", {
        method: "GET",
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      const payload = (await response.json()) as InsightsResponse;
      if (!response.ok) throw new Error(payload.error || "Non è stato possibile recuperare i dati Instagram.");
      setData(payload);
      setUpdatedAt(new Date().toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore durante il caricamento delle statistiche.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInsights();
  }, [loadInsights]);

  return (
    <section className="mt-8 rounded-2xl border border-[#d9b568]/30 bg-[#11141b] p-5 md:p-7">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold tracking-[0.25em] text-[#d9b568]">INSTAGRAM ANALYTICS</p>
          <h2 className="mt-2 text-2xl font-bold text-white">Statistiche reali</h2>
          <p className="mt-1 text-sm text-gray-400">
            {data?.profile?.username ? `@${data.profile.username}` : "Dati ricevuti direttamente da Meta"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadInsights()}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#d9b568] px-4 py-3 font-semibold text-black transition hover:bg-[#e5c782] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw size={17} className={loading ? "animate-spin" : ""} />
          {loading ? "Aggiornamento..." : "Aggiorna statistiche"}
        </button>
      </div>

      {error ? (
        <div role="alert" className="mt-6 rounded-xl border border-yellow-500/40 bg-yellow-500/5 p-4 text-sm leading-6 text-yellow-300">
          {error}
        </div>
      ) : (
        <>
          {data?.profile?.mediaCount === 0 && (
            <div className="mt-6 rounded-xl border border-[#d9b568]/30 bg-[#d9b568]/5 p-4 text-sm leading-6 text-gray-300">
              <p className="font-semibold text-[#d9b568]">Profilo senza post o Reel</p>
              <p className="mt-1">
                Il profilo è collegato e i follower vengono letti da Meta. Non essendoci contenuti pubblicati,
                le statistiche relative ai contenuti potrebbero non essere disponibili. I dati mancanti saranno
                indicati come “Dato non disponibile”, senza trasformarli in zero.
              </p>
            </div>
          )}

          <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-3">
            <div className="rounded-xl border border-white/10 bg-[#08090d] p-4">
              <Users className="mb-3 text-[#d9b568]" size={22} />
              <p className="text-sm text-gray-400">Follower</p>
              <p className="mt-2 text-2xl font-bold text-[#d9b568]">{loading && !data ? "…" : formatNumber(data?.profile?.followers)}</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#08090d] p-4">
              <Video className="mb-3 text-[#d9b568]" size={22} />
              <p className="text-sm text-gray-400">Contenuti pubblicati</p>
              <p className="mt-2 text-2xl font-bold text-[#d9b568]">{loading && !data ? "…" : formatNumber(data?.profile?.mediaCount)}</p>
            </div>
            {cards.map((card) => {
              const Icon = card.icon;
              return (
                <div key={card.key} className="rounded-xl border border-white/10 bg-[#08090d] p-4">
                  <Icon className="mb-3 text-[#d9b568]" size={22} />
                  <p className="text-sm text-gray-400">{card.label}</p>
                  <p className="mt-2 text-2xl font-bold text-[#d9b568]">
                    {loading && !data ? "…" : data?.profile?.mediaCount === 0 ? "—" : formatNumber(data?.metrics?.[card.key]?.value)}
                  </p>
                  <p className="mt-1 text-xs text-gray-500">
                    {data?.profile?.mediaCount === 0 ? "In attesa di contenuti pubblicati" : data?.metrics?.[card.key]?.value == null ? "Dato non disponibile da Meta" : card.description}
                  </p>
                </div>
              );
            })}
          </div>
          <div className="mt-5 flex flex-col gap-1 text-xs text-gray-500 sm:flex-row sm:items-center sm:justify-between">
            <span>{data?.period ?? "Valori giornalieri"}</span>
            <span>{updatedAt ? `Ultimo aggiornamento: ${updatedAt}` : ""}</span>
          </div>
        </>
      )}
    </section>
  );
}
