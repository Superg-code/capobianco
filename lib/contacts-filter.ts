import { supabase } from "@/lib/supabase";
import { getApContactIds } from "@/lib/ap";
import { getVendutiContactIds, ccOrFilter } from "@/lib/contattati";

export const VIRTUAL_FOLDERS = ["RSA", "NR", "RD", "AP", "CC"] as const;

/**
 * Filtro condiviso per la lista contatti (cartella reale o virtuale + ricerca).
 * Usato dalla pagina /contatti, da "seleziona tutti" e dall'invio WhatsApp
 * massivo, così tutti vedono esattamente lo stesso insieme di contatti.
 */
export type ContactsFilterCtx = { apIds?: number[]; vendutiIds?: number[] };

export async function loadFilterCtx(folder: string | null): Promise<ContactsFilterCtx> {
  if (folder === "AP") return { apIds: await getApContactIds() };
  if (folder === "CC") return { vendutiIds: await getVendutiContactIds() };
  return {};
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function applyContactsFilter<T extends { not: any; is: any; eq: any; or: any; in: any }>(
  query: T,
  folder: string | null,
  q: string,
  ctx: ContactsFilterCtx
): T {
  let qy = query;
  if (folder === "RSA") {
    qy = qy.not("wa_contact_id", "is", null).not("ultima_interazione", "is", null).is("appointment_date", null);
  } else if (folder === "NR") {
    qy = qy.not("wa_contact_id", "is", null).is("ultima_interazione", null);
  } else if (folder === "RD") {
    qy = qy.eq("ricontattare_dopo", true).is("appointment_date", null);
  } else if (folder === "CC") {
    qy = qy.or(ccOrFilter(ctx.vendutiIds ?? []));
  } else if (folder === "AP") {
    const ids = ctx.apIds ?? [];
    qy = qy.in("id", ids.length > 0 ? ids : [-1]);
  } else if (folder) {
    qy = qy.eq("folder_id", Number(folder));
  }
  // Ogni parola deve comparire in almeno un campo ("mario rossi" trova Mario Rossi)
  for (const t of searchTokens(q)) {
    qy = qy.or(
      `first_name.ilike.%${t}%,last_name.ilike.%${t}%,email.ilike.%${t}%,phone.ilike.%${t}%,company.ilike.%${t}%,city.ilike.%${t}%`
    );
  }
  return qy;
}

/** Parole della ricerca, ripulite dai caratteri che romperebbero il filtro PostgREST. */
export function searchTokens(q: string): string[] {
  return q
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/[,()*%\\]/g, ""))
    .filter(Boolean)
    .slice(0, 4);
}

/** Tutti i contatti che corrispondono al filtro (supera il limite di 1000 righe di Supabase). */
export async function fetchAllFilteredContacts(
  folder: string | null,
  q: string,
  opts: { onlyWithPhone?: boolean } = {}
): Promise<{ id: number; first_name: string; last_name: string; phone: string | null }[]> {
  const ctx = await loadFilterCtx(folder);
  const PAGE = 1000;
  const out: { id: number; first_name: string; last_name: string; phone: string | null }[] = [];
  for (let from = 0; ; from += PAGE) {
    let query = supabase
      .from("contacts")
      .select("id, first_name, last_name, phone")
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + PAGE - 1);
    if (opts.onlyWithPhone) query = query.not("phone", "is", null);
    query = applyContactsFilter(query, folder, q, ctx);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}
