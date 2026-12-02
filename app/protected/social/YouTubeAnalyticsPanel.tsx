"use client";

import { useState } from "react";
import { BarChart3, Eye, Heart, MessageCircle, Users, Video, RefreshCw } from "lucide-react";

type AnalyticsPayload = {
  error?: string;
  channel?: {
    title: string;
    thumbnail: string | null;
    subscribers: number | null;
    views: number | null;
    videoCount: number | null;
    hiddenSubscriberCount: boolean;
  };
  topVideos?: Array<{
    id: string;
    title: string;
    thumbnail: string | null;
    views: number;
    likes: number;
    comments: number;
  }>;
  fetchedAt?: string;
  metricsNote?: string;
  diagnostics?: {
    channelStatisticsPresent: boolean;
    uploadsPlaylistPresent: boolean;
    playlistRequestStatus: number | null;
    playlistItemCount: number;
    videosRequestStatus: number | null;
    videosReturnedCount: number;
  };
};

const number = (value: number) => new Intl.NumberFormat("it-IT").format(value);

export default function YouTubeAnalyticsPanel() {
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function loadAnalytics() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/social/youtube/analytics", {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
      });
      const payload = (await response.json()) as AnalyticsPayload;
      if (!response.ok) {
        const messages: Record<string, string> = {
          authentication_required: "La sessione è scaduta. Accedi di nuovo.",
          server_configuration_incomplete: "Configurazione server incompleta.",
          youtube_account_not_connected: "Il canale YouTube non risulta collegato.",
          youtube_reauthorization_required: "È necessario rinnovare l'autorizzazione YouTube.",
          youtube_api_request_failed: "YouTube non ha restituito le statistiche. Controlla autorizzazioni e quota API.",
          youtube_channel_mismatch: "Il canale restituito da Google non coincide con quello collegato.",
        };
        throw new Error(messages[payload.error ?? ""] ?? "Impossibile caricare le statistiche.");
      }
      setData(payload);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Errore durante il caricamento.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="mt-8 rounded-2xl border border-[#d9b568]/30 bg-[#11141b] p-5 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[#d9b568]">
            <BarChart3 size={22} />
            <p className="text-sm font-semibold tracking-[0.18em]">YOUTUBE ANALYTICS</p>
          </div>
          <h2 className="mt-2 text-2xl font-bold text-white">Statistiche del canale</h2>
          <p className="mt-2 text-sm text-gray-400">Dati ufficiali restituiti da YouTube Data API.</p>
        </div>
        <button
          type="button"
          onClick={loadAnalytics}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#d9b568] px-5 py-3 font-bold text-black disabled:opacity-60"
        >
          <RefreshCw size={18} className={loading ? "animate-spin" : ""} />
          {loading ? "Caricamento..." : data ? "Aggiorna statistiche" : "Carica statistiche"}
        </button>
      </div>

      {error && <p role="alert" className="mt-5 rounded-xl border border-red-500/30 bg-red-950/30 p-4 text-red-300">{error}</p>}

      {data?.channel && (
        <>
          <div className="mt-6 flex items-center gap-4">
            {data.channel.thumbnail && <img src={data.channel.thumbnail} alt="" className="h-14 w-14 rounded-full object-cover" />}
            <div>
              <h3 className="font-semibold text-white">{data.channel.title}</h3>
              <p className="text-xs text-gray-500">Aggiornato: {data.fetchedAt ? new Date(data.fetchedAt).toLocaleString("it-IT") : "—"}</p>
            </div>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Metric icon={<Users size={18} />} label="Iscritti" value={data.channel.hiddenSubscriberCount ? "Nascosti" : data.channel.subscribers == null ? "N/D" : number(data.channel.subscribers)} />
            <Metric icon={<Eye size={18} />} label="Visualizzazioni" value={data.channel.views == null ? "N/D" : number(data.channel.views)} />
            <Metric icon={<Video size={18} />} label="Video pubblicati" value={data.channel.videoCount == null ? "N/D" : number(data.channel.videoCount)} />
            <Metric icon={<BarChart3 size={18} />} label="Video analizzati" value={number(data.topVideos?.length ?? 0)} />
          </div>
          <div className="mt-7">
            <h3 className="text-lg font-bold text-[#d9b568]">I 5 video più visualizzati tra gli ultimi 10 caricati</h3>
            <div className="mt-4 space-y-3">
              {(data.topVideos ?? []).map((video) => (
                <article key={video.id} className="flex gap-3 rounded-xl bg-[#08090d] p-3">
                  {video.thumbnail && <img src={video.thumbnail} alt="" className="h-20 w-28 rounded-lg object-cover" />}
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 font-semibold text-white">{video.title}</p>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-400">
                      <span className="inline-flex items-center gap-1"><Eye size={14} />{number(video.views)}</span>
                      <span className="inline-flex items-center gap-1"><Heart size={14} />{number(video.likes)}</span>
                      <span className="inline-flex items-center gap-1"><MessageCircle size={14} />{number(video.comments)}</span>
                    </div>
                  </div>
                </article>
              ))}
              {!data.topVideos?.length && (
                <div className="rounded-xl border border-[#d9b568]/20 bg-[#08090d] p-4">
                  <p className="font-semibold text-white">{data.channel.videoCount === 0 ? "Il tuo canale è ancora vuoto" : "Nessun video pubblico da mostrare"}</p>
                  <p className="mt-2 text-sm leading-6 text-gray-400">{data.channel.videoCount === 0 ? "Quando pubblicherai i primi video, VIRAL CASH GLOBAL potrà recuperare le statistiche disponibili e mostrarle qui." : "Non sono stati recuperati video pubblici tra gli ultimi caricamenti. Potrai riprovare con Aggiorna statistiche."}</p>
                </div>
              )}
            </div>
          </div>
          <div className="mt-5 rounded-xl border border-[#d9b568]/20 bg-[#08090d] p-4 text-xs leading-5 text-gray-400">
            <p>{data.metricsNote}</p>
            <p className="mt-2">Controllo tecnico: statistiche canale {data.diagnostics?.channelStatisticsPresent ? "presenti" : "non restituite"}; playlist caricamenti {data.diagnostics?.uploadsPlaylistPresent ? "trovata" : "non trovata"}; risposta playlist HTTP {data.diagnostics?.playlistRequestStatus ?? "non eseguita"}; elementi playlist {data.diagnostics?.playlistItemCount ?? 0}; risposta video HTTP {data.diagnostics?.videosRequestStatus ?? "non eseguita"}; video restituiti {data.diagnostics?.videosReturnedCount ?? 0}.</p>
          </div>
        </>
      )}
    </section>
  );
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-xl bg-[#08090d] p-4">
      <div className="flex items-center gap-2 text-[#d9b568]">{icon}<span className="text-xs text-gray-400">{label}</span></div>
      <p className="mt-2 text-xl font-bold text-white">{value}</p>
    </div>
  );
}
