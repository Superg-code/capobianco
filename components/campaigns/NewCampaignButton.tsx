"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Loader2 } from "lucide-react";
import { CAMPAIGN_TYPES, type CampaignTipo } from "@/lib/campaign-config";

export default function NewCampaignButton({ tipo }: { tipo: CampaignTipo }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setLoading(true);
    setError(null);
    const res = await fetch("/api/campaigns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tipo }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Errore nella creazione");
      setLoading(false);
      return;
    }
    router.push(`${CAMPAIGN_TYPES[tipo].href}/${data.id}`);
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        onClick={create}
        disabled={loading}
        className="flex items-center gap-2 bg-brand hover:bg-brand-dark disabled:opacity-60 text-text font-semibold text-sm px-4 py-2 rounded-lg transition-colors"
      >
        {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
        Nuova campagna
      </button>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
