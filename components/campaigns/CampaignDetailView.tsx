import { notFound, redirect } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { getSession } from "@/lib/auth";
import { getCampaignStats } from "@/lib/campaign-stats";
import type { CampaignTipo } from "@/lib/campaign-config";
import CampaignEditor from "./CampaignEditor";

export default async function CampaignDetailView({ tipo, id }: { tipo: CampaignTipo; id: string }) {
  const session = await getSession();
  if (!session) redirect("/login");

  const campaignId = Number(id);
  if (!Number.isFinite(campaignId)) notFound();

  const [{ data: campaign }, { data: files }, { data: folders }, { data: tags }, stats] = await Promise.all([
    supabase.from("campaigns").select("*").eq("id", campaignId).eq("tipo", tipo).maybeSingle(),
    supabase.from("campaign_files").select("*").eq("campaign_id", campaignId).order("created_at"),
    supabase.from("contact_folders").select("id, name").order("name"),
    supabase.from("tags").select("id, name, color").order("name"),
    getCampaignStats(campaignId),
  ]);
  if (!campaign) notFound();

  return (
    <CampaignEditor
      campaign={campaign}
      initialFiles={files ?? []}
      folders={folders ?? []}
      tags={tags ?? []}
      stats={stats}
      isAdmin={session.role === "admin"}
    />
  );
}
