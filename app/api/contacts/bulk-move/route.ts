import { supabase } from "@/lib/supabase";
import { getSession } from "@/lib/auth";
import { NextResponse } from "next/server";

// POST /api/contacts/bulk-move  { ids: number[], folder_id: number | null }
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const ids: number[] = Array.isArray(body.ids) ? body.ids.map(Number).filter(Number.isFinite) : [];
  const folderId = body.folder_id === null || body.folder_id === undefined ? null : Number(body.folder_id);
  if (ids.length === 0) return NextResponse.json({ error: "Nessun contatto selezionato" }, { status: 400 });

  const CHUNK = 500;
  for (let i = 0; i < ids.length; i += CHUNK) {
    const { error } = await supabase
      .from("contacts")
      .update({ folder_id: folderId })
      .in("id", ids.slice(i, i + CHUNK));
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ moved: ids.length });
}
