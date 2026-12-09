"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, Save, Loader2, Trash2, Upload, FileText, ImageIcon, Film, Users, Bot,
  Paperclip, Send, X, CheckCircle2, AlertCircle,
} from "lucide-react";
import {
  ALLOWED_FILE_TYPES, CAMPAIGN_TYPES, formatBytes,
  type CampaignTargetType, type CampaignTipo,
} from "@/lib/campaign-config";
import type { CampaignStats } from "@/lib/campaign-stats";
import TemplatePreview from "./TemplatePreview";

type Campaign = {
  id: number; tipo: CampaignTipo; titolo: string; ai_prompt: string | null;
  target_type: CampaignTargetType; target_id: number | null;
  status: "bozza" | "inviata"; sent_at: string | null;
};
type CampaignFile = { id: number; file_name: string; public_url: string; mime_type: string; size_bytes: number };
type Option = { id: number; name: string; color?: string };

type Props = {
  campaign: Campaign;
  initialFiles: CampaignFile[];
  folders: Option[];
  tags: Option[];
  stats: CampaignStats;
  isAdmin: boolean;
};

type Upload = { key: string; name: string; error?: string };
type SendPhase = "idle" | "confirm" | "running" | "done";

const TARGETS: { value: CampaignTargetType; label: string }[] = [
  { value: "all", label: "Tutti" },
  { value: "folder", label: "Cartella" },
  { value: "tag", label: "Tag" },
];

const inputCls =
  "w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand focus:border-transparent transition disabled:bg-gray-50";

function FileIcon({ mime }: { mime: string }) {
  if (mime.startsWith("image/")) return <ImageIcon className="w-4 h-4 text-blue-500" />;
  if (mime.startsWith("video/")) return <Film className="w-4 h-4 text-purple-500" />;
  return <FileText className="w-4 h-4 text-red-500" />;
}

export default function CampaignEditor({ campaign, initialFiles, folders, tags, stats, isAdmin }: Props) {
  const router = useRouter();
  const cfg = CAMPAIGN_TYPES[campaign.tipo];

  // --- form ---
  const [titolo, setTitolo] = useState(campaign.titolo);
  const [targetType, setTargetType] = useState<CampaignTargetType>(campaign.target_type);
  const [targetId, setTargetId] = useState<number | null>(campaign.target_id);
  const [prompt, setPrompt] = useState(campaign.ai_prompt ?? "");
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const dirty =
    titolo !== campaign.titolo ||
    targetType !== campaign.target_type ||
    (targetType !== "all" && targetId !== campaign.target_id) ||
    prompt !== (campaign.ai_prompt ?? "");

  // --- conteggio destinatari ---
  const [recipientCount, setRecipientCount] = useState<number | null>(null);
  useEffect(() => {
    if (targetType !== "all" && !targetId) {
      setRecipientCount(0);
      return;
    }
    let cancelled = false;
    setRecipientCount(null);
    const qs = new URLSearchParams({ target_type: targetType, ...(targetId ? { target_id: String(targetId) } : {}) });
    fetch(`/api/campaigns/recipients-preview?${qs}`)
      .then((r) => r.json())
      .then((d) => !cancelled && setRecipientCount(typeof d.count === "number" ? d.count : 0))
      .catch(() => !cancelled && setRecipientCount(0));
    return () => {
      cancelled = true;
    };
  }, [targetType, targetId]);

  // --- file ---
  const [files, setFiles] = useState(initialFiles);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);

  async function uploadOne(file: File) {
    const key = `${file.name}-${Date.now()}-${Math.random()}`;
    setUploads((u) => [...u, { key, name: file.name }]);
    const fail = (error: string) =>
      setUploads((u) => u.map((x) => (x.key === key ? { ...x, error } : x)));

    const rule = ALLOWED_FILE_TYPES[file.type];
    if (!rule) return fail("Formato non supportato");
    if (file.size > rule.maxBytes) return fail(`Max ${formatBytes(rule.maxBytes)} per ${rule.label}`);

    try {
      const meta = { file_name: file.name, mime_type: file.type, size_bytes: file.size };
      const signRes = await fetch(`/api/campaigns/${campaign.id}/files/sign`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(meta),
      });
      const sign = await signRes.json();
      if (!signRes.ok) return fail(sign.error ?? "Errore");

      const form = new FormData();
      form.append("cacheControl", "3600");
      form.append("", file);
      const put = await fetch(sign.signed_url, { method: "PUT", body: form, headers: { "x-upsert": "false" } });
      if (!put.ok) return fail("Caricamento non riuscito");

      const regRes = await fetch(`/api/campaigns/${campaign.id}/files`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...meta, path: sign.path }),
      });
      const reg = await regRes.json();
      if (!regRes.ok) return fail(reg.error ?? "Errore");

      setFiles((f) => [...f, reg.file]);
      setUploads((u) => u.filter((x) => x.key !== key));
    } catch {
      fail("Errore di rete");
    }
  }

  function handleFiles(list: FileList | null) {
    if (!list) return;
    Array.from(list).forEach(uploadOne);
    if (fileInput.current) fileInput.current.value = "";
  }

  async function removeFile(id: number) {
    const prev = files;
    setFiles((f) => f.filter((x) => x.id !== id));
    const res = await fetch(`/api/campaigns/${campaign.id}/files/${id}`, { method: "DELETE" });
    if (!res.ok) setFiles(prev);
  }

  // --- salvataggio ---
  async function save(): Promise<boolean> {
    if (targetType !== "all" && !targetId) {
      setSaveMsg({ ok: false, text: `Seleziona ${targetType === "folder" ? "una cartella" : "un tag"}` });
      return false;
    }
    setSaving(true);
    setSaveMsg(null);
    const res = await fetch(`/api/campaigns/${campaign.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ titolo, ai_prompt: prompt, target_type: targetType, target_id: targetId }),
    });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) {
      setSaveMsg({ ok: false, text: data.error ?? "Errore nel salvataggio" });
      return false;
    }
    setSaveMsg({ ok: true, text: "Salvato" });
    router.refresh();
    return true;
  }

  async function deleteCampaign() {
    if (!window.confirm(`Eliminare la campagna "${campaign.titolo}" e i suoi file?`)) return;
    const res = await fetch(`/api/campaigns/${campaign.id}`, { method: "DELETE" });
    if (res.ok) {
      router.push(cfg.href);
      router.refresh();
    }
  }

  // --- invio ---
  const [phase, setPhase] = useState<SendPhase>("idle");
  const [confirmText, setConfirmText] = useState("");
  const [total, setTotal] = useState(0);
  const [skipped, setSkipped] = useState(0);
  const [progress, setProgress] = useState(0);
  const [errors, setErrors] = useState(0);

  async function startSend() {
    if (confirmText.trim().toLowerCase() !== "sicuro") return;
    if (dirty && !(await save())) {
      setPhase("idle");
      return;
    }
    setPhase("running");
    setProgress(0);
    setErrors(0);

    const res = await fetch(`/api/campaigns/${campaign.id}/recipients`);
    const data = await res.json().catch(() => ({}));
    const list: { id: number }[] = data.contacts ?? [];
    setTotal(list.length);
    setSkipped(data.already_sent ?? 0);

    let errCount = 0;
    for (let i = 0; i < list.length; i++) {
      try {
        const r = await fetch(`/api/campaigns/${campaign.id}/send`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contact_id: list[i].id }),
        });
        if (!r.ok) errCount++;
      } catch {
        errCount++;
      }
      setProgress(i + 1);
      setErrors(errCount);
    }
    setPhase("done");
  }

  function closeSend() {
    if (phase === "running") return;
    if (phase === "done") router.refresh();
    setPhase("idle");
    setConfirmText("");
  }

  const ro = !isAdmin;

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Link href={cfg.href} className="p-2 rounded-lg hover:bg-gray-100 transition-colors text-text-muted">
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-text-muted uppercase tracking-wide">Campagna {cfg.label}</p>
          <input
            value={titolo}
            onChange={(e) => setTitolo(e.target.value)}
            disabled={ro}
            className="w-full text-2xl font-heading font-bold text-text bg-transparent border-b border-transparent hover:border-gray-200 focus:border-brand focus:outline-none disabled:hover:border-transparent"
          />
        </div>
        <span
          className={
            campaign.status === "inviata"
              ? "text-xs font-semibold px-2.5 py-1 rounded-full bg-green-50 text-green-700"
              : "text-xs font-semibold px-2.5 py-1 rounded-full bg-gray-100 text-text-muted"
          }
        >
          {campaign.status === "inviata" ? "Inviata" : "Bozza"}
        </span>
        {isAdmin && (
          <button onClick={deleteCampaign} title="Elimina campagna" className="p-2 rounded-lg hover:bg-red-50 text-text-muted hover:text-red-600">
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Destinatari */}
      <section className="bg-white rounded-xl border border-gray-100 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-text-muted" />
          <h2 className="font-heading font-semibold text-text text-sm">Destinatari</h2>
          <span className="ml-auto text-xs text-text-muted">
            {recipientCount === null ? "Calcolo…" : `${recipientCount} contatti con telefono`}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg border border-gray-200 p-0.5 bg-gray-50">
            {TARGETS.map((t) => (
              <button
                key={t.value}
                disabled={ro}
                onClick={() => {
                  setTargetType(t.value);
                  setTargetId(t.value === campaign.target_type ? campaign.target_id : null);
                }}
                className={
                  targetType === t.value
                    ? "px-4 py-1.5 text-sm font-semibold rounded-md bg-white shadow-sm text-text"
                    : "px-4 py-1.5 text-sm font-semibold rounded-md text-text-muted hover:text-text"
                }
              >
                {t.label}
              </button>
            ))}
          </div>
          {targetType !== "all" && (
            <select
              value={targetId ?? ""}
              disabled={ro}
              onChange={(e) => setTargetId(Number(e.target.value) || null)}
              className={`${inputCls} max-w-xs`}
            >
              <option value="">{targetType === "folder" ? "Scegli cartella…" : "Scegli tag…"}</option>
              {(targetType === "folder" ? folders : tags).map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>
          )}
        </div>
      </section>

      <TemplatePreview />

      {/* File */}
      <section className="bg-white rounded-xl border border-gray-100 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Paperclip className="w-4 h-4 text-text-muted" />
          <h2 className="font-heading font-semibold text-text text-sm">File da inviare</h2>
          <span className="ml-auto text-xs text-text-muted">Inviati dopo la prima risposta del cliente</span>
        </div>

        {files.length > 0 && (
          <ul className="divide-y divide-gray-100 border border-gray-100 rounded-lg">
            {files.map((f) => (
              <li key={f.id} className="flex items-center gap-3 px-3 py-2">
                {f.mime_type.startsWith("image/") ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={f.public_url} alt="" className="w-10 h-10 rounded object-cover border border-gray-100" />
                ) : (
                  <div className="w-10 h-10 rounded bg-gray-50 flex items-center justify-center">
                    <FileIcon mime={f.mime_type} />
                  </div>
                )}
                <a href={f.public_url} target="_blank" rel="noreferrer" className="flex-1 min-w-0 text-sm text-text truncate hover:underline">
                  {f.file_name}
                </a>
                <span className="text-xs text-text-muted">{formatBytes(f.size_bytes)}</span>
                {isAdmin && (
                  <button onClick={() => removeFile(f.id)} className="p-1.5 rounded hover:bg-red-50 text-text-muted hover:text-red-600">
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        {uploads.map((u) => (
          <div key={u.key} className="flex items-center gap-2 text-sm">
            {u.error ? <AlertCircle className="w-4 h-4 text-red-500" /> : <Loader2 className="w-4 h-4 animate-spin text-text-muted" />}
            <span className="truncate text-text">{u.name}</span>
            {u.error && (
              <>
                <span className="text-xs text-red-600">{u.error}</span>
                <button onClick={() => setUploads((x) => x.filter((y) => y.key !== u.key))} className="ml-auto p-1 text-text-muted">
                  <X className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        ))}

        {isAdmin && (
          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFiles(e.dataTransfer.files);
            }}
            className="flex flex-col items-center justify-center gap-1 border-2 border-dashed border-gray-200 hover:border-brand rounded-lg py-6 cursor-pointer transition-colors"
          >
            <Upload className="w-5 h-5 text-text-muted" />
            <span className="text-sm font-semibold text-text">Carica uno o più file</span>
            <span className="text-xs text-text-muted">JPG/PNG fino a 5 MB · MP4 fino a 16 MB · PDF fino a 50 MB</span>
            <input
              ref={fileInput}
              type="file"
              multiple
              accept={Object.keys(ALLOWED_FILE_TYPES).join(",")}
              onChange={(e) => handleFiles(e.target.files)}
              className="hidden"
            />
          </label>
        )}
        {!isAdmin && files.length === 0 && <p className="text-sm text-text-muted">Nessun file.</p>}
      </section>

      {/* Prompt */}
      <section className="bg-white rounded-xl border border-gray-100 p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Bot className="w-4 h-4 text-text-muted" />
          <h2 className="font-heading font-semibold text-text text-sm">Istruzioni per l&apos;assistente</h2>
        </div>
        <p className="text-xs text-text-muted">
          Come deve parlare l&apos;assistente quando il cliente risponde: tono, cosa proporre, informazioni sull&apos;offerta o sull&apos;evento.
        </p>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          disabled={ro}
          rows={10}
          className={`${inputCls} font-mono text-[13px] leading-relaxed`}
        />
      </section>

      {/* Azioni */}
      {isAdmin && (
        <div className="sticky bottom-4 bg-white rounded-xl border border-gray-200 shadow-lg p-4 flex flex-wrap items-center gap-3">
          <div className="text-xs text-text-muted flex-1 min-w-[180px]">
            {stats.inviati > 0 ? (
              <>
                <b className="text-text">{stats.inviati}</b> inviati · <b className="text-text">{stats.risposte}</b> risposte
                {stats.errori > 0 && <> · <span className="text-amber-600">{stats.errori} errori</span></>}
              </>
            ) : (
              "Non ancora inviata"
            )}
            {saveMsg && (
              <span className={saveMsg.ok ? "ml-2 text-green-600" : "ml-2 text-red-600"}>{saveMsg.text}</span>
            )}
          </div>
          <button
            onClick={save}
            disabled={!dirty || saving}
            className="flex items-center gap-2 px-4 py-2 text-sm font-semibold border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-40"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Salva
          </button>
          <button
            onClick={() => setPhase("confirm")}
            disabled={recipientCount === 0}
            className="flex items-center gap-2 px-5 py-2 bg-[#25D366] hover:bg-[#1ebe5d] disabled:opacity-40 text-white font-semibold text-sm rounded-lg transition-colors"
          >
            <Send className="w-4 h-4" />
            {stats.inviati > 0 ? "Invia ai nuovi destinatari" : "Invia campagna"}
          </button>
        </div>
      )}

      {/* Modale invio */}
      {phase !== "idle" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={closeSend} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-heading font-bold text-text text-lg">Invia campagna</h2>
              {phase !== "running" && (
                <button onClick={closeSend} className="p-1.5 hover:bg-gray-100 rounded-lg">
                  <X className="w-4 h-4 text-text-muted" />
                </button>
              )}
            </div>

            {phase === "confirm" && (
              <>
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 space-y-1">
                  <p className="text-sm font-semibold text-amber-800">Attenzione</p>
                  <p className="text-sm text-amber-700">
                    Il messaggio WhatsApp verrà inviato a {recipientCount ?? "…"} contatti
                    {stats.inviati > 0 && " (chi l'ha già ricevuto verrà saltato)"}. Le loro risposte saranno gestite
                    dall&apos;assistente di questa campagna. L&apos;invio non è reversibile.
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-text mb-1.5">
                    Scrivi <span className="font-mono bg-gray-100 px-1 rounded">sicuro</span> per confermare
                  </label>
                  <input
                    value={confirmText}
                    onChange={(e) => setConfirmText(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && startSend()}
                    placeholder="sicuro"
                    autoFocus
                    className={inputCls}
                  />
                </div>
                <div className="flex gap-3 justify-end pt-1">
                  <button onClick={closeSend} className="px-4 py-2 text-sm font-semibold border border-gray-200 rounded-lg hover:bg-gray-50">
                    Annulla
                  </button>
                  <button
                    onClick={startSend}
                    disabled={confirmText.trim().toLowerCase() !== "sicuro"}
                    className="px-5 py-2 bg-[#25D366] hover:bg-[#1ebe5d] disabled:opacity-40 text-white font-semibold text-sm rounded-lg"
                  >
                    Invia
                  </button>
                </div>
              </>
            )}

            {phase === "running" && (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <Loader2 className="w-5 h-5 animate-spin text-[#25D366]" />
                  <p className="text-sm text-text">Invio in corso… {progress} / {total}</p>
                </div>
                <div className="w-full bg-gray-100 rounded-full h-2">
                  <div
                    className="bg-[#25D366] h-2 rounded-full transition-all duration-300"
                    style={{ width: total > 0 ? `${(progress / total) * 100}%` : "0%" }}
                  />
                </div>
                {errors > 0 && (
                  <p className="text-xs text-amber-600 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" /> {errors} errori finora
                  </p>
                )}
                <p className="text-xs text-text-muted">Non chiudere questa pagina durante l&apos;invio.</p>
              </div>
            )}

            {phase === "done" && (
              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-green-500 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-text">
                      {total === 0 ? "Nessun nuovo destinatario" : `${progress - errors} messaggi inviati`}
                    </p>
                    {errors > 0 && <p className="text-xs text-amber-600">{errors} non inviati per errore (puoi riprovare)</p>}
                    {skipped > 0 && <p className="text-xs text-text-muted">{skipped} avevano già ricevuto la campagna</p>}
                  </div>
                </div>
                <div className="flex justify-end">
                  <button onClick={closeSend} className="px-4 py-2 text-sm font-semibold bg-brand hover:bg-brand-dark text-text rounded-lg">
                    Chiudi
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
