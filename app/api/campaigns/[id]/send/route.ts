import { supabase } from "@/lib/supabase";
import { getSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { sendWaTemplate, toWaPhone } from "@/lib/whatsapp";
import { TEMPLATE_NOVITA } from "@/lib/whatsapp-templates";

// Invia il template della campagna a UN contatto (il client itera sui destinatari)
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Non autorizzato" }, { status: 403 });
  }

  const campaignId = Number(params.id);
  const { contact_id } = await req.json();
  const contactId = Number(contact_id);

  const [{ data: campaign }, { data: contact }] = await Promise.all([
    supabase.from("campaigns").select("id, tipo").eq("id", campaignId).maybeSingle(),
    supabase.from("contacts").select("id, phone").eq("id", contactId).maybeSingle(),
  ]);
  if (!campaign) return NextResponse.json({ error: "Campagna non trovata" }, { status: 404 });
  if (!contact) return NextResponse.json({ error: "Contatto non trovato" }, { status: 404 });

  const waPhone = contact.phone ? toWaPhone(contact.phone) : null;
  const now = new Date().toISOString();

  const result = waPhone
    ? await sendWaTemplate(waPhone, TEMPLATE_NOVITA.name, TEMPLATE_NOVITA.language)
    : ({ ok: false, error: "Numero di telefono non valido" } as const);

  if (!result.ok) {
    await supabase.from("campaign_recipients").upsert({
      campaign_id: campaignId, contact_id: contactId, status: "errore", error: result.error, sent_at: now,
    });
    return NextResponse.json({ error: result.error }, { status: 502 });
  }

  const sessionId = `camp_${campaignId}_${contactId}_${Date.now()}`;

  await Promise.all([
    supabase.from("campaign_recipients").upsert({
      campaign_id: campaignId, contact_id: contactId, status: "inviato", error: null,
      wa_message_id: result.messageId, session_id: sessionId, sent_at: now,
      replied_at: null, files_sent_at: null,
    }),
    // La risposta del cliente verrà instradata al workflow campagne
    supabase.from("contacts").update({
      n8n_session_id: sessionId, active_campaign_id: campaignId, wa_contact_id: waPhone,
    }).eq("id", contactId),
    supabase.from("interactions").insert({
      contact_id: contactId, tipo: "whatsapp_outbound", agente: `campagna_${campaign.tipo}`,
      contenuto: TEMPLATE_NOVITA.body, session_id: sessionId,
    }),
    supabase.from("campaigns").update({ status: "inviata", sent_at: now }).eq("id", campaignId).is("sent_at", null),
  ]);

  return NextResponse.json({ ok: true, session_id: sessionId });
}
