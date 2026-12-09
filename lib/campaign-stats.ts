import { supabase } from "@/lib/supabase";

export type CampaignStats = { inviati: number; risposte: number; errori: number };

export async function getCampaignStats(campaignId: number): Promise<CampaignStats> {
  const count = (status: "inviato" | "errore" | "risposto") =>
    supabase
      .from("campaign_recipients")
      .select("contact_id", { count: "exact", head: true })
      .eq("campaign_id", campaignId)
      .eq("status", status)
      .then((r) => r.count ?? 0);
  const [inviato, risposto, errori] = await Promise.all([count("inviato"), count("risposto"), count("errore")]);
  // "risposto" implica che il template è stato consegnato
  return { inviati: inviato + risposto, risposte: risposto, errori };
}
