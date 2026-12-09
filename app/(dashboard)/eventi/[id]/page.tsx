import CampaignDetailView from "@/components/campaigns/CampaignDetailView";

export default function EventiCampaignPage({ params }: { params: { id: string } }) {
  return <CampaignDetailView tipo="eventi" id={params.id} />;
}
