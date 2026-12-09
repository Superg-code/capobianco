import { supabase } from "@/lib/supabase";
import { getSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { CAMPAIGN_TYPES, isCampaignTipo } from "@/lib/campaign-config";

// Crea una nuova campagna in bozza
export async function POST(req: Request) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Non autorizzato" }, { status: 403 });
  }

  const { tipo, titolo } = await req.json();
  if (!isCampaignTipo(tipo)) return NextResponse.json({ error: "Tipo non valido" }, { status: 400 });

  const { data, error } = await supabase
    .from("campaigns")
    .insert({
      tipo,
      titolo: titolo?.trim() || `Nuova campagna ${CAMPAIGN_TYPES[tipo].label.toLowerCase()}`,
      ai_prompt: CAMPAIGN_TYPES[tipo].defaultPrompt,
      created_by_id: Number(session.sub),
    })
    .select("id")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ id: data.id }, { status: 201 });
}
