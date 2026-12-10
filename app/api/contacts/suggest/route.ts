import { supabase } from "@/lib/supabase";
import { getSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { applyContactsFilter, searchTokens } from "@/lib/contacts-filter";

// GET /api/contacts/suggest?q=<testo>
// Suggerimenti per la barra di ricerca contatti (max 8). Ogni parola digitata
// deve comparire in almeno un campo, così "mario rossi" trova Mario Rossi.
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });

  const q = (new URL(req.url).searchParams.get("q") ?? "").trim();
  if (q.length < 2) return NextResponse.json({ contacts: [] });

  const tokens = searchTokens(q);
  if (tokens.length === 0) return NextResponse.json({ contacts: [] });

  let query = supabase
    .from("contacts")
    .select("id, first_name, last_name, company, city, phone")
    .order("updated_at", { ascending: false })
    .limit(8);

  query = applyContactsFilter(query, null, q, {});

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ contacts: data ?? [] });
}
