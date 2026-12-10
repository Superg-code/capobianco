import { getSession } from "@/lib/auth";
import { fetchAllFilteredContacts } from "@/lib/contacts-filter";
import { NextResponse } from "next/server";

// GET /api/contacts/ids?folder=<id|RSA|NR|RD|AP|CC>&q=<ricerca>
// Restituisce gli ID di TUTTI i contatti che corrispondono al filtro corrente
// (usato da "Seleziona tutti i contatti" nella lista).
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });

  const url = new URL(req.url);
  const folder = url.searchParams.get("folder") || null;
  const q = url.searchParams.get("q") ?? "";

  try {
    const rows = await fetchAllFilteredContacts(folder, q);
    return NextResponse.json({ ids: rows.map((r) => r.id) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
