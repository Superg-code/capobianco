"use client";

import { useState } from "react";
import { MessageCircle, X, Loader2, CheckCircle2, AlertCircle } from "lucide-react";

type EligibleContact = { id: number };

type Phase = "idle" | "confirm" | "running" | "done";

type Props = {
  /** Cartella attiva (id reale o RSA/NR/RD/AP/CC). null = tutti i contatti. */
  folder?: string | null;
  folderLabel?: string | null;
  /** Ricerca attiva: se presente, si contattano solo i risultati della ricerca. */
  q?: string;
  total?: number;
  /** Se passato, contatta SOLO questi contatti (selezione manuale). */
  ids?: number[];
  compact?: boolean;
  onDone?: () => void;
};

export default function BulkWhatsAppButton({ folder = null, folderLabel = null, q = "", total, ids, compact, onDone }: Props) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [confirmText, setConfirmText] = useState("");
  const [contacts, setContacts] = useState<EligibleContact[]>([]);
  const [progress, setProgress] = useState(0);
  const [errors, setErrors] = useState(0);
  const [skipped, setSkipped] = useState(0);

  const scopeText = ids
    ? `i ${ids.length} contatti selezionati`
    : folderLabel
    ? `tutti i contatti in «${folderLabel}»${q ? ` che corrispondono a "${q}"` : ""}`
    : q
    ? `tutti i contatti che corrispondono a "${q}"`
    : "tutti i contatti";

  const buttonLabel = ids
    ? `Contatta selezionati (${ids.length})`
    : folderLabel
    ? `Contatta tutti in «${folderLabel}»${total !== undefined ? ` (${total})` : ""}`
    : q
    ? `Contatta risultati ricerca${total !== undefined ? ` (${total})` : ""}`
    : "Avvia tutte le conversazioni WhatsApp";

  async function openModal() {
    setConfirmText("");
    setPhase("confirm");
  }

  function closeModal() {
    if (phase === "running") return;
    setPhase("idle");
    setConfirmText("");
    setContacts([]);
    setProgress(0);
    setErrors(0);
    setSkipped(0);
    if (phase === "done") onDone?.();
  }

  async function handleConfirm() {
    if (confirmText.trim().toLowerCase() !== "sicuro") return;

    setPhase("running");
    setProgress(0);
    setErrors(0);
    setSkipped(0);

    let eligible: EligibleContact[];
    if (ids) {
      eligible = ids.map((id) => ({ id }));
    } else {
      const params = new URLSearchParams();
      if (folder) params.set("folder", folder);
      if (q) params.set("q", q);
      const res = await fetch(`/api/contacts/bulk-whatsapp${params.toString() ? `?${params}` : ""}`);
      const data = await res.json().catch(() => ({}));
      eligible = data.contacts ?? [];
    }
    setContacts(eligible);

    if (eligible.length === 0) {
      setPhase("done");
      return;
    }

    let errCount = 0;
    let skipCount = 0;
    for (let i = 0; i < eligible.length; i++) {
      const contact = eligible[i];
      try {
        const r = await fetch(`/api/contacts/${contact.id}/start-whatsapp`, { method: "POST" });
        // 400 = contatto senza numero di telefono (possibile solo con selezione manuale)
        if (r.status === 400) skipCount++;
        else if (!r.ok) errCount++;
      } catch {
        errCount++;
      }
      setProgress(i + 1);
      setErrors(errCount);
      setSkipped(skipCount);
    }

    setPhase("done");
  }

  const canConfirm = confirmText.trim().toLowerCase() === "sicuro";

  return (
    <>
      <button
        onClick={openModal}
        className={`flex items-center gap-2 bg-[#25D366] hover:bg-[#1ebe5d] text-white font-semibold text-sm rounded-lg transition-colors ${
          compact ? "px-3 py-1.5" : "px-4 py-2"
        }`}
      >
        <MessageCircle className="w-4 h-4" />
        {buttonLabel}
      </button>

      {phase !== "idle" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={closeModal} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-heading font-bold text-text text-lg">Avvia conversazioni WhatsApp</h2>
              {phase !== "running" && (
                <button onClick={closeModal} className="p-1.5 hover:bg-gray-100 rounded-lg">
                  <X className="w-4 h-4 text-text-muted" />
                </button>
              )}
            </div>

            {phase === "confirm" && (
              <>
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 space-y-1">
                  <p className="text-sm font-semibold text-amber-800">Attenzione</p>
                  <p className="text-sm text-amber-700">
                    Questa azione avvierà una nuova conversazione WhatsApp per{" "}
                    <strong>{scopeText}</strong> con numero di telefono, inclusi quelli con conversazione
                    già in corso. L&apos;operazione non è reversibile.
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-text mb-1.5">
                    Scrivi <span className="font-mono bg-gray-100 px-1 rounded">sicuro</span> per confermare
                  </label>
                  <input
                    type="text"
                    value={confirmText}
                    onChange={e => setConfirmText(e.target.value)}
                    onKeyDown={e => e.key === "Enter" && canConfirm && handleConfirm()}
                    placeholder="sicuro"
                    autoFocus
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand focus:border-transparent transition"
                  />
                </div>
                <div className="flex gap-3 justify-end pt-1">
                  <button
                    onClick={closeModal}
                    className="px-4 py-2 text-sm font-semibold border border-gray-200 rounded-lg hover:bg-gray-50"
                  >
                    Annulla
                  </button>
                  <button
                    onClick={handleConfirm}
                    disabled={!canConfirm}
                    className="px-5 py-2 bg-[#25D366] hover:bg-[#1ebe5d] disabled:opacity-40 text-white font-semibold text-sm rounded-lg transition-colors"
                  >
                    Avvia
                  </button>
                </div>
              </>
            )}

            {phase === "running" && (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <Loader2 className="w-5 h-5 animate-spin text-[#25D366]" />
                  <p className="text-sm text-text">
                    Avvio conversazioni… {progress} / {contacts.length}
                  </p>
                </div>
                <div className="w-full bg-gray-100 rounded-full h-2">
                  <div
                    className="bg-[#25D366] h-2 rounded-full transition-all duration-300"
                    style={{ width: contacts.length > 0 ? `${(progress / contacts.length) * 100}%` : "0%" }}
                  />
                </div>
                {errors > 0 && (
                  <p className="text-xs text-amber-600 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    {errors} errori finora
                  </p>
                )}
                <p className="text-xs text-text-muted">Non chiudere questa finestra durante l'operazione.</p>
              </div>
            )}

            {phase === "done" && (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="w-5 h-5 text-green-500" />
                  <div>
                    <p className="text-sm font-semibold text-text">
                      {contacts.length === 0
                        ? "Nessun contatto disponibile"
                        : `${progress - errors - skipped} conversazioni avviate`}
                    </p>
                    {skipped > 0 && (
                      <p className="text-xs text-text-muted">{skipped} saltati perché senza numero di telefono</p>
                    )}
                    {contacts.length > 0 && errors > 0 && (
                      <p className="text-xs text-amber-600">{errors} non avviate per errore</p>
                    )}
                    {contacts.length === 0 && (
                      <p className="text-xs text-text-muted">
                        Nessun contatto con numero di telefono trovato.
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    onClick={closeModal}
                    className="px-4 py-2 text-sm font-semibold bg-brand hover:bg-brand-dark text-text rounded-lg transition-colors"
                  >
                    Chiudi
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
