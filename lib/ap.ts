import { supabase } from "@/lib/supabase";
import { getVendutiContactIds } from "@/lib/contattati";

const AP_THRESHOLD = 2;
const AP_MIN_MESSAGE_LENGTH = 3;

/**
 * ID dei contatti AP (Alto Potenziale): >= AP_THRESHOLD messaggi WhatsApp inbound
 * con contenuto reale (esclude righe NULL/vuote, artefatto del flusso di avvio
 * conversazione), senza appuntamento, non marcati "ricontattare dopo",
 * non marcati "contattato" e senza vendite "vinto".
 */
export async function getApContactIds(): Promise<number[]> {
  const { data: inboundData } = await supabase
    .from("interactions")
    .select("contact_id, contenuto")
    .eq("tipo", "whatsapp_inbound");

  const inboundCounts: Record<number, number> = {};
  for (const r of inboundData ?? []) {
    const text = (r.contenuto ?? "").trim();
    if (text.length < AP_MIN_MESSAGE_LENGTH) continue;
    inboundCounts[r.contact_id] = (inboundCounts[r.contact_id] ?? 0) + 1;
  }
  const candidateIds = Object.entries(inboundCounts)
    .filter(([, n]) => n >= AP_THRESHOLD)
    .map(([id]) => Number(id));

  if (candidateIds.length === 0) return [];

  // Chi ha comprato esce da AP (finisce in CC — Clienti contattati)
  const venduti = new Set(await getVendutiContactIds(candidateIds));
  const apIds = candidateIds.filter((id) => !venduti.has(id));
  if (apIds.length === 0) return [];

  const { data } = await supabase
    .from("contacts")
    .select("id")
    .in("id", apIds)
    .is("appointment_date", null)
    .is("contattato_at", null)
    .or("ricontattare_dopo.is.null,ricontattare_dopo.eq.false");

  return (data ?? []).map((c) => c.id);
}

export async function getApCount(): Promise<number> {
  const ids = await getApContactIds();
  return ids.length;
}
