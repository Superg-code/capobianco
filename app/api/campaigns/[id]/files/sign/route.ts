import { supabase } from "@/lib/supabase";
import { getSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { ALLOWED_FILE_TYPES, CAMPAIGN_BUCKET, formatBytes } from "@/lib/campaign-config";

// Restituisce un URL firmato: il browser carica il file direttamente su Supabase Storage
// (evita il limite di 4.5 MB sul body delle richieste Vercel).
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Non autorizzato" }, { status: 403 });
  }

  const { file_name, mime_type, size_bytes } = await req.json();
  const rule = ALLOWED_FILE_TYPES[mime_type];
  if (!rule) return NextResponse.json({ error: "Formato non supportato (JPG, PNG, PDF, MP4)" }, { status: 400 });
  if (Number(size_bytes) > rule.maxBytes) {
    return NextResponse.json({ error: `File troppo grande: max ${formatBytes(rule.maxBytes)} per ${rule.label}` }, { status: 400 });
  }

  const safeName = String(file_name ?? "file").normalize("NFD").replace(/[^\w.-]+/g, "_").slice(-80);
  const path = `${Number(params.id)}/${Date.now()}-${safeName}`;

  const { data, error } = await supabase.storage.from(CAMPAIGN_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return NextResponse.json({ error: error?.message ?? "Errore storage" }, { status: 500 });

  return NextResponse.json({ signed_url: data.signedUrl, path });
}
