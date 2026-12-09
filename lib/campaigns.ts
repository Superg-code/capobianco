import { supabase } from "@/lib/supabase";
import { toWaPhone } from "@/lib/whatsapp";
import type { CampaignTargetType } from "@/lib/campaign-config";

export type RecipientContact = { id: number; first_name: string; last_name: string; phone: string };

const PAGE = 1000; // PostgREST restituisce al massimo 1000 righe per richiesta

async function fetchContactsWithPhone(folderId?: number): Promise<RecipientContact[]> {
  const out: RecipientContact[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = supabase
      .from("contacts")
      .select("id, first_name, last_name, phone")
      .not("phone", "is", null)
      .order("id")
      .range(from, from + PAGE - 1);
    if (folderId !== undefined) q = q.eq("folder_id", folderId);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as RecipientContact[]));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

async function fetchTagContactIds(tagId: number): Promise<Set<number>> {
  const ids = new Set<number>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("contact_tags")
      .select("contact_id")
      .eq("tag_id", tagId)
      .order("contact_id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    (data ?? []).forEach((r) => ids.add(r.contact_id));
    if (!data || data.length < PAGE) break;
  }
  return ids;
}

/**
 * Contatti destinatari di una campagna: solo con telefono valido,
 * deduplicati per numero WhatsApp (lo stesso numero riceve un solo messaggio).
 */
export async function resolveRecipients(
  targetType: CampaignTargetType,
  targetId: number | null
): Promise<RecipientContact[]> {
  let contacts: RecipientContact[];
  if (targetType === "folder") {
    if (!targetId) return [];
    contacts = await fetchContactsWithPhone(targetId);
  } else if (targetType === "tag") {
    if (!targetId) return [];
    const ids = await fetchTagContactIds(targetId);
    if (ids.size === 0) return [];
    contacts = (await fetchContactsWithPhone()).filter((c) => ids.has(c.id));
  } else {
    contacts = await fetchContactsWithPhone();
  }

  const seen = new Set<string>();
  return contacts.filter((c) => {
    const wa = toWaPhone(c.phone);
    if (!wa || seen.has(wa)) return false;
    seen.add(wa);
    return true;
  });
}
