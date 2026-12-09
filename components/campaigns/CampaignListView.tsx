import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, FileText } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { getSession } from "@/lib/auth";
import { getCampaignStats } from "@/lib/campaign-stats";
import { CAMPAIGN_TYPES, type CampaignTipo } from "@/lib/campaign-config";
import CampaignIcon from "./CampaignIcon";
import NewCampaignButton from "./NewCampaignButton";
import TemplatePreview from "./TemplatePreview";

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("it-IT", { day: "2-digit", month: "short", year: "numeric" });
}

export default async function CampaignListView({ tipo }: { tipo: CampaignTipo }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const isAdmin = session.role === "admin";
  const cfg = CAMPAIGN_TYPES[tipo];

  const [{ data: campaigns }, { data: folders }, { data: tags }] = await Promise.all([
    supabase.from("campaigns").select("*").eq("tipo", tipo).order("created_at", { ascending: false }),
    supabase.from("contact_folders").select("id, name"),
    supabase.from("tags").select("id, name, color"),
  ]);

  const rows = await Promise.all(
    (campaigns ?? []).map(async (c) => {
      const [stats, { count: fileCount }] = await Promise.all([
        getCampaignStats(c.id),
        supabase.from("campaign_files").select("id", { count: "exact", head: true }).eq("campaign_id", c.id),
      ]);
      return { ...c, stats, fileCount: fileCount ?? 0 };
    })
  );

  const folderName = new Map((folders ?? []).map((f) => [f.id, f.name]));
  const tagName = new Map((tags ?? []).map((t) => [t.id, t.name]));
  const targetLabel = (type: string, id: number | null) =>
    type === "folder" ? `Cartella: ${folderName.get(id ?? 0) ?? "—"}`
      : type === "tag" ? `Tag: ${tagName.get(id ?? 0) ?? "—"}`
      : "Tutti i contatti";

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="bg-brand rounded-lg p-2">
            <CampaignIcon tipo={tipo} className="w-5 h-5 text-text" />
          </div>
          <div>
            <h1 className="font-heading text-2xl font-bold text-text">{cfg.label}</h1>
            <p className="text-sm text-text-muted">{cfg.description}</p>
          </div>
        </div>
        {isAdmin && <NewCampaignButton tipo={tipo} />}
      </div>

      <TemplatePreview note="Tutte le campagne partono con questo messaggio. Quando il cliente risponde, l'assistente prosegue con le istruzioni e i file della campagna." />

      <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
        {rows.length === 0 ? (
          <div className="p-10 text-center text-sm text-text-muted">
            Nessuna campagna {cfg.label.toLowerCase()} ancora.
            {isAdmin && " Crea la prima con «Nuova campagna»."}
          </div>
        ) : (
          <ul className="divide-y divide-gray-100">
            {rows.map((c) => (
              <li key={c.id}>
                <Link
                  href={`${cfg.href}/${c.id}`}
                  className="flex items-center gap-4 px-5 py-4 hover:bg-gray-50 transition-colors"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-semibold text-text truncate">{c.titolo}</p>
                      <span
                        className={
                          c.status === "inviata"
                            ? "text-xs font-semibold px-2 py-0.5 rounded-full bg-green-50 text-green-700"
                            : "text-xs font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-text-muted"
                        }
                      >
                        {c.status === "inviata" ? "Inviata" : "Bozza"}
                      </span>
                    </div>
                    <p className="text-xs text-text-muted mt-0.5">
                      {targetLabel(c.target_type, c.target_id)} · creata il {formatDate(c.created_at)}
                      {c.fileCount > 0 && (
                        <span className="inline-flex items-center gap-1 ml-2">
                          <FileText className="w-3 h-3" /> {c.fileCount}
                        </span>
                      )}
                    </p>
                  </div>
                  {c.status === "inviata" && (
                    <div className="hidden sm:flex gap-5 text-center">
                      <div>
                        <p className="text-sm font-bold text-text">{c.stats.inviati}</p>
                        <p className="text-[11px] text-text-muted">inviati</p>
                      </div>
                      <div>
                        <p className="text-sm font-bold text-text">{c.stats.risposte}</p>
                        <p className="text-[11px] text-text-muted">risposte</p>
                      </div>
                    </div>
                  )}
                  <ChevronRight className="w-4 h-4 text-text-muted flex-shrink-0" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
