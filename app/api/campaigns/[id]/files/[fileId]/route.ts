import { supabase } from "@/lib/supabase";
import { getSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { CAMPAIGN_BUCKET } from "@/lib/campaign-config";

export async function DELETE(_req: Request, { params }: { params: { id: string; fileId: string } }) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Non autorizzato" }, { status: 403 });
  }

  const { data: file } = await supabase
    .from("campaign_files")
    .select("id, storage_path")
    .eq("id", Number(params.fileId))
    .eq("campaign_id", Number(params.id))
    .maybeSingle();
  if (!file) return NextResponse.json({ error: "File non trovato" }, { status: 404 });

  await supabase.storage.from(CAMPAIGN_BUCKET).remove([file.storage_path]);
  const { error } = await supabase.from("campaign_files").delete().eq("id", file.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
