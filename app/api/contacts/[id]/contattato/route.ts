import { supabase } from "@/lib/supabase";
import { getSessionOrToken } from "@/lib/api-auth";
import { NextResponse } from "next/server";

/**
 * POST — segna il contatto come "contattato" (va in CC — Clienti contattati, esce da AP).
 * Body opzionale: { nota?: string } — se presente viene aggiunta in coda alle note del contatto, con data.
 */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const session = await getSessionOrToken(req);
  if (!session) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });

  const id = Number(params.id);
  const body = await req.json().catch(() => ({}));
  const nota = typeof body?.nota === "string" ? body.nota.trim() : "";

  const { data: contact } = await supabase
    .from("contacts")
    .select("id, notes")
    .eq("id", id)
    .maybeSingle();
  if (!contact) return NextResponse.json({ error: "Contatto non trovato" }, { status: 404 });

  const now = new Date();
  const updates: { contattato_at: string; updated_at: string; notes?: string } = {
    contattato_at: now.toISOString(),
    updated_at: now.toISOString(),
  };

  if (nota) {
    const data = now.toLocaleDateString("it-IT", { timeZone: "Europe/Rome" });
    const riga = `[${data} · Contattato] ${nota}`;
    updates.notes = contact.notes ? `${contact.notes}\n${riga}` : riga;
  }

  const { error } = await supabase.from("contacts").update(updates).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true, contattato_at: updates.contattato_at });
}

/** DELETE — annulla "contattato" (le note eventualmente aggiunte restano). */
export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  const session = await getSessionOrToken(req);
  if (!session) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });

  const { error } = await supabase
    .from("contacts")
    .update({ contattato_at: null, updated_at: new Date().toISOString() })
    .eq("id", Number(params.id));
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
