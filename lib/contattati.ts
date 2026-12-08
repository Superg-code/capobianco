import { supabase } from "@/lib/supabase";

/**
 * ID dei contatti che hanno comprato: almeno una vendita in stato "vinto".
 * Se `contactIds` è passato, limita la ricerca a quei contatti.
 */
export async function getVendutiContactIds(contactIds?: number[]): Promise<number[]> {
  if (contactIds && contactIds.length === 0) return [];
  let query = supabase.from("sales").select("contact_id").eq("status", "vinto");
  if (contactIds) query = query.in("contact_id", contactIds);
  const { data } = await query;
  return Array.from(new Set((data ?? []).map((s) => s.contact_id)));
}

/**
 * Filtro PostgREST per la cartella virtuale CC (Clienti contattati):
 * contatti marcati "contattato" OPPURE che hanno comprato.
 */
export function ccOrFilter(vendutiIds: number[]): string {
  return vendutiIds.length > 0
    ? `contattato_at.not.is.null,id.in.(${vendutiIds.join(",")})`
    : "contattato_at.not.is.null";
}
