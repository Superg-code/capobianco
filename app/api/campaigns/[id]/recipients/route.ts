import { supabase } from "@/lib/supabase";
import { getSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { resolveRecipients } from "@/lib/campaigns";

// Destinatari ancora da raggiungere (esclude chi ha già ricevuto questa campagna)
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Non autorizzato" }, { status: 403 });
  }
  const id = Number(params.id);

  const { data: campaign } = await supabase
    .from("campaigns").select("target_type, target_id").eq("id", id).maybeSingle();
  if (!campaign) return NextResponse.json({ error: "Campagna non trovata" }, { status: 404 });

  try {
    const [all, { data: sent }] = await Promise.all([
      resolveRecipients(campaign.target_type, campaign.target_id),
      supabase.from("campaign_recipients").select("contact_id").eq("campaign_id", id).neq("status", "errore"),
    ]);
    const already = new Set((sent ?? []).map((r) => r.contact_id));
    return NextResponse.json({
      contacts: all.filter((c) => !already.has(c.id)),
      already_sent: already.size,
    });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
