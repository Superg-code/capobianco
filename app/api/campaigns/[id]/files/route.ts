import { supabase } from "@/lib/supabase";
import { getSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { ALLOWED_FILE_TYPES, CAMPAIGN_BUCKET } from "@/lib/campaign-config";

// Registra un file già caricato su Storage tramite URL firmato
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Non autorizzato" }, { status: 403 });
  }

  const campaignId = Number(params.id);
  const { path, file_name, mime_type, size_bytes } = await req.json();
  if (typeof path !== "string" || !path.startsWith(`${campaignId}/`) || !ALLOWED_FILE_TYPES[mime_type]) {
    return NextResponse.json({ error: "Dati file non validi" }, { status: 400 });
  }

  const publicUrl = supabase.storage.from(CAMPAIGN_BUCKET).getPublicUrl(path).data.publicUrl;

  const { data, error } = await supabase
    .from("campaign_files")
    .insert({
      campaign_id: campaignId, file_name: String(file_name), storage_path: path,
      public_url: publicUrl, mime_type, size_bytes: Number(size_bytes) || 0,
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ file: data }, { status: 201 });
}
