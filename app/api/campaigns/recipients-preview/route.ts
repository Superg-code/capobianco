import { getSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { resolveRecipients } from "@/lib/campaigns";
import type { CampaignTargetType } from "@/lib/campaign-config";

// Conteggio destinatari per una selezione (usato dall'editor prima di salvare)
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });

  const url = new URL(req.url);
  const targetType = (url.searchParams.get("target_type") ?? "all") as CampaignTargetType;
  const targetId = Number(url.searchParams.get("target_id")) || null;

  try {
    const contacts = await resolveRecipients(targetType, targetId);
    return NextResponse.json({ count: contacts.length });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
