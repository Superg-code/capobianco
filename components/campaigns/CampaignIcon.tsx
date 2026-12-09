import { Wrench, PartyPopper } from "lucide-react";
import type { CampaignTipo } from "@/lib/campaign-config";

export default function CampaignIcon({ tipo, className }: { tipo: CampaignTipo; className?: string }) {
  const Icon = tipo === "manutenzione" ? Wrench : PartyPopper;
  return <Icon className={className} />;
}
