import CampaignDetailView from "@/components/campaigns/CampaignDetailView";

export default function ManutenzioneCampaignPage({ params }: { params: { id: string } }) {
  return <CampaignDetailView tipo="manutenzione" id={params.id} />;
}
