import { getSession } from "@/lib/auth";
import { fetchAllFilteredContacts } from "@/lib/contacts-filter";
import { NextResponse } from "next/server";

// Restituisce i contatti con numero di telefono che corrispondono al filtro:
//   ?folder=<id|RSA|NR|RD|AP|CC>&q=<ricerca>   (stesso filtro della lista contatti)
//   ?folder_id=<id>                              (compatibilità: solo cartella reale)
// Senza parametri: tutti i contatti con telefono.
export async function GET(req: Request) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Non autorizzato" }, { status: 403 });
  }

  const url = new URL(req.url);
  const folder = url.searchParams.get("folder") || url.searchParams.get("folder_id") || null;
  const q = url.searchParams.get("q") ?? "";

  try {
    const contacts = await fetchAllFilteredContacts(folder, q, { onlyWithPhone: true });
    return NextResponse.json({ contacts });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
