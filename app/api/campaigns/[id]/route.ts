import { supabase } from "@/lib/supabase";
import { getSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { CAMPAIGN_BUCKET } from "@/lib/campaign-config";

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Non autorizzato" }, { status: 403 });
  }

  const body = await req.json();
  const update: {
    titolo?: string; ai_prompt?: string | null;
    target_type?: "all" | "folder" | "tag"; target_id?: number | null; updated_at: string;
  } = { updated_at: new Date().toISOString() };

  if (typeof body.titolo === "string") {
    if (!body.titolo.trim()) return NextResponse.json({ error: "Titolo obbligatorio" }, { status: 400 });
    update.titolo = body.titolo.trim();
  }
  if (typeof body.ai_prompt === "string") update.ai_prompt = body.ai_prompt;
  if (body.target_type !== undefined) {
    if (!["all", "folder", "tag"].includes(body.target_type)) {
      return NextResponse.json({ error: "Destinatari non validi" }, { status: 400 });
    }
    update.target_type = body.target_type;
    update.target_id = body.target_type === "all" ? null : Number(body.target_id) || null;
    if (body.target_type !== "all" && !update.target_id) {
      return NextResponse.json({ error: "Seleziona una cartella o un tag" }, { status: 400 });
    }
  }

  const { error } = await supabase.from("campaigns").update(update).eq("id", Number(params.id));
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Non autorizzato" }, { status: 403 });
  }
  const id = Number(params.id);

  const { data: files } = await supabase.from("campaign_files").select("storage_path").eq("campaign_id", id);
  if (files && files.length > 0) {
    await supabase.storage.from(CAMPAIGN_BUCKET).remove(files.map((f) => f.storage_path));
  }

  const { error } = await supabase.from("campaigns").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
