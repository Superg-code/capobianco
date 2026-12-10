"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import BulkWhatsAppButton from "./BulkWhatsAppButton";
import { Search, ChevronLeft, ChevronRight, Users, Mail, Phone, Building2, FolderInput, X, Check, PhoneCall, ShoppingBag, Loader2, CheckSquare } from "lucide-react";

type Contact = {
  id: number;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  city: string | null;
  created_by_name: string | null;
  updated_at: string;
  folder_id: number | null;
  contattato_at: string | null;
  ha_comprato: boolean;
};

type ContattatoModal =
  | { step: "ask"; contact: Contact }
  | { step: "nota"; contact: Contact }
  | { step: "undo"; contact: Contact };

type Tag = { id: number; name: string; color: string };
type Suggestion = { id: number; first_name: string; last_name: string; company: string | null; city: string | null; phone: string | null };
type FolderItem = { id: number; name: string; contact_count: number };

type Props = {
  contacts: Contact[];
  tagsMap: Record<number, Tag[]>;
  folders: FolderItem[];
  total: number;
  page: number;
  totalPages: number;
  q: string;
  activeFolder: string | null;
  isAdmin?: boolean;
};

export default function ContactsTable({
  contacts,
  tagsMap,
  folders,
  total,
  page,
  totalPages,
  q,
  activeFolder,
  isAdmin = false,
}: Props) {
  const router = useRouter();
  const [searchValue, setSearchValue] = useState(q);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [showSuggest, setShowSuggest] = useState(false);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const searchBoxRef = useRef<HTMLFormElement>(null);

  // Suggerimenti mentre si scrive (debounce 250 ms)
  useEffect(() => {
    const term = searchValue.trim();
    if (term.length < 2) {
      setSuggestions([]);
      setSuggestLoading(false);
      return;
    }
    setSuggestLoading(true);
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/contacts/suggest?q=${encodeURIComponent(term)}`, { signal: ctrl.signal });
        const data = await res.json().catch(() => ({}));
        setSuggestions(data.contacts ?? []);
        setHighlight(-1);
      } catch {
        /* richiesta annullata: è arrivata una nuova lettera */
      } finally {
        if (!ctrl.signal.aborted) setSuggestLoading(false);
      }
    }, 250);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [searchValue]);

  // Chiude la tendina cliccando fuori
  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) setShowSuggest(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  function openSuggestion(s: Suggestion) {
    setShowSuggest(false);
    router.push(`/contatti/${s.id}`);
  }

  function onSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!showSuggest || suggestions.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlight((h) => (h + 1) % suggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((h) => (h <= 0 ? suggestions.length - 1 : h - 1));
    } else if (e.key === "Enter" && highlight >= 0) {
      e.preventDefault();
      openSuggestion(suggestions[highlight]);
    } else if (e.key === "Escape") {
      setShowSuggest(false);
    }
  }
  const [, startTransition] = useTransition();
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [movingTo, setMovingTo] = useState<number | null | "clear">(undefined as unknown as null);
  const [showMoveDropdown, setShowMoveDropdown] = useState(false);
  const [moving, setMoving] = useState(false);
  const [ccModal, setCcModal] = useState<ContattatoModal | null>(null);
  const [nota, setNota] = useState("");
  const [ccSaving, setCcSaving] = useState(false);
  const [ccError, setCcError] = useState<string | null>(null);
  const [selectingAll, setSelectingAll] = useState(false);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [gotoValue, setGotoValue] = useState("");

  // Cambiando cartella o ricerca la selezione si azzera (cambiando pagina resta)
  useEffect(() => {
    setSelected(new Set());
  }, [activeFolder, q]);

  const pageIds = contacts.map((c) => c.id);
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(id));
  const allSelected = total > 0 && selected.size >= total;

  async function selectAllMatching() {
    setSelectingAll(true);
    try {
      const params = new URLSearchParams();
      if (activeFolder) params.set("folder", activeFolder);
      if (q) params.set("q", q);
      const res = await fetch(`/api/contacts/ids${params.toString() ? `?${params}` : ""}`);
      const data = await res.json().catch(() => ({}));
      if (Array.isArray(data.ids)) setSelected(new Set(data.ids as number[]));
    } finally {
      setSelectingAll(false);
    }
  }

  function goToPage(e: React.FormEvent) {
    e.preventDefault();
    const n = Math.floor(Number(gotoValue));
    if (!Number.isFinite(n) || n < 1) return;
    router.push(pageLink(Math.min(n, totalPages)));
    setGotoValue("");
  }

  // Numeri di pagina da mostrare: prima, ultima, e 2 attorno a quella corrente
  const pageNumbers: (number | "…")[] = [];
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || Math.abs(p - page) <= 2) pageNumbers.push(p);
    else if (pageNumbers[pageNumbers.length - 1] !== "…") pageNumbers.push("…");
  }

  function openContattato(contact: Contact, e: React.MouseEvent) {
    e.stopPropagation();
    setNota("");
    setCcError(null);
    setCcModal({ step: contact.contattato_at ? "undo" : "ask", contact });
  }

  function closeContattato() {
    if (ccSaving) return;
    setCcModal(null);
  }

  async function submitContattato(withNota: boolean) {
    if (!ccModal) return;
    setCcSaving(true);
    setCcError(null);
    try {
      const undo = ccModal.step === "undo";
      const res = await fetch(`/api/contacts/${ccModal.contact.id}/contattato`, {
        method: undo ? "DELETE" : "POST",
        headers: { "Content-Type": "application/json" },
        body: undo ? undefined : JSON.stringify(withNota ? { nota } : {}),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setCcError(data.error ?? "Errore durante il salvataggio");
        return;
      }
      setCcModal(null);
      router.refresh();
    } finally {
      setCcSaving(false);
    }
  }

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setShowSuggest(false);
    startTransition(() => {
      const params = new URLSearchParams();
      if (searchValue) params.set("q", searchValue);
      if (activeFolder) params.set("folder", activeFolder);
      router.push(`/contatti${params.toString() ? `?${params}` : ""}`);
    });
  }

  function toggleSelect(id: number, e: React.MouseEvent) {
    e.stopPropagation();
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allPageSelected) pageIds.forEach((id) => next.delete(id));
      else pageIds.forEach((id) => next.add(id));
      return next;
    });
  }

  async function handleMoveSelected(folderId: number | null) {
    if (selected.size === 0) return;
    setMoving(true);
    setShowMoveDropdown(false);
    setMoveError(null);
    try {
      const res = await fetch("/api/contacts/bulk-move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: Array.from(selected), folder_id: folderId }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setMoveError(data.error ?? "Errore durante lo spostamento");
        return;
      }
      setSelected(new Set());
      router.refresh();
    } finally {
      setMoving(false);
    }
  }

  function pageLink(p: number) {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (activeFolder) params.set("folder", activeFolder);
    params.set("page", String(p));
    return `/contatti?${params}`;
  }

  return (
    <div className="space-y-4">
      {/* Search bar con suggerimenti */}
      <form onSubmit={handleSearch} className="relative" ref={searchBoxRef}>
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
        <input
          value={searchValue}
          onChange={(e) => { setSearchValue(e.target.value); setShowSuggest(true); }}
          onFocus={() => setShowSuggest(true)}
          onKeyDown={onSearchKeyDown}
          placeholder="Cerca per nome, email, telefono, azienda..."
          autoComplete="off"
          role="combobox"
          aria-expanded={showSuggest && suggestions.length > 0}
          aria-controls="contact-suggestions"
          className="w-full border border-gray-200 rounded-lg pl-9 pr-9 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand bg-white"
        />
        {suggestLoading && (
          <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-text-muted" />
        )}
        {showSuggest && searchValue.trim().length >= 2 && !suggestLoading && (
          <div
            id="contact-suggestions"
            role="listbox"
            className="absolute top-full left-0 right-0 mt-1 z-30 bg-white border border-gray-200 rounded-xl shadow-lg py-1 max-h-80 overflow-y-auto"
          >
            {suggestions.length === 0 ? (
              <p className="px-4 py-2.5 text-sm text-text-muted">Nessun contatto trovato</p>
            ) : (
              suggestions.map((s, i) => (
                <button
                  key={s.id}
                  type="button"
                  role="option"
                  aria-selected={i === highlight}
                  onMouseEnter={() => setHighlight(i)}
                  onClick={() => openSuggestion(s)}
                  className={`w-full flex items-center gap-3 px-4 py-2 text-left ${i === highlight ? "bg-brand/10" : "hover:bg-gray-50"}`}
                >
                  <div className="bg-brand/20 rounded-full w-7 h-7 flex items-center justify-center flex-shrink-0">
                    <span className="text-[11px] font-bold text-brand-dark">
                      {s.first_name?.[0] ?? ""}{s.last_name?.[0] ?? ""}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-text truncate">{s.first_name} {s.last_name}</p>
                    <p className="text-xs text-text-muted truncate">
                      {[s.company, s.city, s.phone].filter(Boolean).join(" · ") || "—"}
                    </p>
                  </div>
                </button>
              ))
            )}
            <button
              type="submit"
              className="w-full text-left px-4 py-2 text-xs font-semibold text-brand-dark hover:bg-gray-50 border-t border-gray-100 mt-1"
            >
              Mostra tutti i risultati per &quot;{searchValue.trim()}&quot; →
            </button>
          </div>
        )}
      </form>

      {/* Seleziona tutti i contatti (di tutte le pagine) */}
      {total > 0 && !allSelected && (
        <div className="flex items-center gap-3 text-sm">
          <button
            onClick={selectAllMatching}
            disabled={selectingAll}
            className="flex items-center gap-1.5 font-semibold text-brand-dark hover:underline disabled:opacity-50"
          >
            {selectingAll ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckSquare className="w-4 h-4" />}
            Seleziona tutti i {total} contatti{activeFolder || q ? " di questa vista" : ""}
          </button>
          {allPageSelected && selected.size === pageIds.length && totalPages > 1 && (
            <span className="text-text-muted">· selezionati i {pageIds.length} di questa pagina</span>
          )}
        </div>
      )}

      {/* Barra azioni selezione multipla */}
      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-3 bg-brand/10 border border-brand/20 rounded-lg px-4 py-2.5">
          <span className="text-sm font-semibold text-brand-dark">
            {allSelected ? "Tutti i " : ""}{selected.size} contatt{selected.size === 1 ? "o" : "i"} selezionat{selected.size === 1 ? "o" : "i"}
          </span>
          <div className="relative">
            <button
              onClick={() => setShowMoveDropdown((v) => !v)}
              disabled={moving}
              className="flex items-center gap-1.5 text-sm font-semibold bg-white border border-gray-200 hover:bg-gray-50 px-3 py-1.5 rounded-lg transition-colors"
            >
              <FolderInput className="w-4 h-4" />
              {moving ? "Spostamento…" : "Sposta in cartella"}
            </button>
            {showMoveDropdown && (
              <div className="absolute top-full left-0 mt-1 z-20 bg-white border border-gray-200 rounded-xl shadow-lg w-52 py-1 max-h-60 overflow-y-auto">
                <button
                  onClick={() => handleMoveSelected(null)}
                  className="w-full text-left px-4 py-2 text-sm hover:bg-gray-50 text-text-muted"
                >
                  Rimuovi dalla cartella
                </button>
                <div className="border-t border-gray-100 my-1" />
                {folders.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => handleMoveSelected(f.id)}
                    className="w-full text-left px-4 py-2 text-sm hover:bg-gray-50 text-text"
                  >
                    {f.name}
                  </button>
                ))}
              </div>
            )}
          </div>
          {isAdmin && (
            <BulkWhatsAppButton
              ids={Array.from(selected)}
              compact
              onDone={() => { setSelected(new Set()); router.refresh(); }}
            />
          )}
          {moveError && <span className="text-xs text-red-600">{moveError}</span>}
          <button
            onClick={() => setSelected(new Set())}
            title="Deseleziona tutti"
            className="ml-auto p-1.5 text-text-muted hover:text-text hover:bg-white/60 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
        {contacts.length === 0 ? (
          <div className="py-16 text-center">
            <Users className="w-10 h-10 text-gray-300 mx-auto mb-3" />
            <p className="text-text-muted">
              {q ? `Nessun risultato per "${q}"` : "Nessun contatto in questa sezione"}
            </p>
            {!q && !activeFolder && (
              <Link href="/contatti/nuovo" className="text-brand-dark text-sm font-semibold hover:underline mt-2 inline-block">
                Aggiungi il primo contatto →
              </Link>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50">
                  <th className="px-3 py-3 w-8">
                    <input
                      type="checkbox"
                      checked={allPageSelected}
                      title="Seleziona i contatti di questa pagina"
                      onChange={toggleAll}
                      className="rounded border-gray-300 text-brand focus:ring-brand"
                    />
                  </th>
                  <th className="text-left px-4 py-3 text-xs font-bold text-text-muted uppercase tracking-wide">Nome</th>
                  <th className="text-left px-4 py-3 text-xs font-bold text-text-muted uppercase tracking-wide">Email</th>
                  <th className="text-left px-4 py-3 text-xs font-bold text-text-muted uppercase tracking-wide">Telefono</th>
                  <th className="text-left px-4 py-3 text-xs font-bold text-text-muted uppercase tracking-wide">Azienda</th>
                  <th className="text-left px-4 py-3 text-xs font-bold text-text-muted uppercase tracking-wide">Città</th>
                  <th className="text-left px-4 py-3 text-xs font-bold text-text-muted uppercase tracking-wide">Tag</th>
                  <th className="text-left px-4 py-3 text-xs font-bold text-text-muted uppercase tracking-wide">Inserito da</th>
                  <th className="text-left px-4 py-3 text-xs font-bold text-text-muted uppercase tracking-wide">Acquisto</th>
                  <th className="text-left px-4 py-3 text-xs font-bold text-text-muted uppercase tracking-wide">Contattato</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {contacts.map((contact) => {
                  const tags = tagsMap[contact.id] ?? [];
                  const isSelected = selected.has(contact.id);
                  return (
                    <tr
                      key={contact.id}
                      className={`hover:bg-gray-50 transition-colors cursor-pointer ${isSelected ? "bg-brand/5" : ""}`}
                      onClick={() => router.push(`/contatti/${contact.id}`)}
                    >
                      <td className="px-3 py-3" onClick={(e) => toggleSelect(contact.id, e)}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {}}
                          className="rounded border-gray-300 text-brand focus:ring-brand"
                        />
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <div className="bg-brand/20 rounded-full w-8 h-8 flex items-center justify-center flex-shrink-0">
                            <span className="text-xs font-bold text-brand-dark">
                              {contact.first_name?.[0] ?? ""}{contact.last_name?.[0] ?? ""}
                            </span>
                          </div>
                          <span className="text-sm font-semibold text-text">
                            {contact.first_name} {contact.last_name}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-sm text-text-muted">
                        {contact.email ? (
                          <span className="flex items-center gap-1.5">
                            <Mail className="w-3.5 h-3.5" />
                            {contact.email}
                          </span>
                        ) : "—"}
                      </td>
                      <td className="px-4 py-3.5 text-sm text-text-muted">
                        {contact.phone ? (
                          <span className="flex items-center gap-1.5">
                            <Phone className="w-3.5 h-3.5" />
                            {contact.phone}
                          </span>
                        ) : "—"}
                      </td>
                      <td className="px-4 py-3.5 text-sm text-text-muted">
                        {contact.company ? (
                          <span className="flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5" />
                            {contact.company}
                          </span>
                        ) : "—"}
                      </td>
                      <td className="px-4 py-3.5 text-sm text-text-muted">{contact.city ?? "—"}</td>
                      <td className="px-4 py-3.5">
                        {tags.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {tags.map((tag) => (
                              <span
                                key={tag.id}
                                className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold text-white"
                                style={{ backgroundColor: tag.color }}
                              >
                                {tag.name}
                              </span>
                            ))}
                          </div>
                        ) : "—"}
                      </td>
                      <td className="px-4 py-3.5 text-sm text-text-muted">{contact.created_by_name ?? "—"}</td>
                      <td className="px-4 py-3.5">
                        {contact.ha_comprato ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-green-100 text-green-700 whitespace-nowrap">
                            <ShoppingBag className="w-3 h-3" /> Ha comprato
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-text-muted whitespace-nowrap">
                            Non ha comprato
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        {contact.contattato_at ? (
                          <button
                            onClick={(e) => openContattato(contact, e)}
                            title={`Contattato il ${new Date(contact.contattato_at).toLocaleDateString("it-IT")} — clicca per annullare`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-green-50 text-green-700 border border-green-200 hover:bg-green-100 whitespace-nowrap"
                          >
                            <Check className="w-3.5 h-3.5" />
                            {new Date(contact.contattato_at).toLocaleDateString("it-IT")}
                          </button>
                        ) : (
                          <button
                            onClick={(e) => openContattato(contact, e)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-brand hover:bg-brand-dark text-text whitespace-nowrap transition-colors"
                          >
                            <PhoneCall className="w-3.5 h-3.5" />
                            Contattato
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-text-muted">
            Pagina {page} di {totalPages} ({total} contatti)
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={pageLink(page - 1)}
              className={`flex items-center gap-1 px-3 py-1.5 text-sm border rounded-lg transition-colors ${
                page <= 1
                  ? "pointer-events-none opacity-40 border-gray-200"
                  : "border-gray-200 hover:bg-gray-50"
              }`}
            >
              <ChevronLeft className="w-4 h-4" /> Precedente
            </Link>
            {pageNumbers.map((p, i) =>
              p === "…" ? (
                <span key={`gap-${i}`} className="px-1 text-sm text-text-muted">…</span>
              ) : (
                <Link
                  key={p}
                  href={pageLink(p)}
                  className={`min-w-[2rem] text-center px-2 py-1.5 text-sm border rounded-lg transition-colors ${
                    p === page
                      ? "bg-brand border-brand font-semibold text-text pointer-events-none"
                      : "border-gray-200 hover:bg-gray-50"
                  }`}
                >
                  {p}
                </Link>
              )
            )}
            <Link
              href={pageLink(page + 1)}
              className={`flex items-center gap-1 px-3 py-1.5 text-sm border rounded-lg transition-colors ${
                page >= totalPages
                  ? "pointer-events-none opacity-40 border-gray-200"
                  : "border-gray-200 hover:bg-gray-50"
              }`}
            >
              Successiva <ChevronRight className="w-4 h-4" />
            </Link>
            <form onSubmit={goToPage} className="flex items-center gap-1.5 ml-2">
              <label className="text-sm text-text-muted" htmlFor="goto-page">Vai a pagina</label>
              <input
                id="goto-page"
                type="number"
                min={1}
                max={totalPages}
                value={gotoValue}
                onChange={(e) => setGotoValue(e.target.value)}
                placeholder={String(page)}
                className="w-16 border border-gray-200 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
              />
              <button
                type="submit"
                className="px-3 py-1.5 text-sm font-semibold border border-gray-200 rounded-lg hover:bg-gray-50"
              >
                Vai
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Popup "Contattato" */}
      {ccModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={closeContattato} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-heading font-bold text-text text-lg">
                {ccModal.contact.first_name} {ccModal.contact.last_name}
              </h2>
              <button onClick={closeContattato} className="p-1.5 hover:bg-gray-100 rounded-lg">
                <X className="w-4 h-4 text-text-muted" />
              </button>
            </div>

            {ccModal.step === "ask" && (
              <>
                <p className="text-sm text-text">Vuoi aggiungere una nota?</p>
                <div className="flex gap-3 justify-end">
                  <button
                    onClick={() => submitContattato(false)}
                    disabled={ccSaving}
                    className="flex items-center gap-2 px-4 py-2 text-sm font-semibold border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50"
                  >
                    {ccSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                    No
                  </button>
                  <button
                    onClick={() => setCcModal({ step: "nota", contact: ccModal.contact })}
                    disabled={ccSaving}
                    className="px-5 py-2 bg-brand hover:bg-brand-dark text-text font-semibold text-sm rounded-lg transition-colors disabled:opacity-50"
                  >
                    Sì
                  </button>
                </div>
              </>
            )}

            {ccModal.step === "nota" && (
              <>
                <textarea
                  autoFocus
                  value={nota}
                  onChange={(e) => setNota(e.target.value)}
                  rows={4}
                  placeholder="Scrivi la nota…"
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
                />
                <div className="flex gap-3 justify-end">
                  <button
                    onClick={() => setCcModal({ step: "ask", contact: ccModal.contact })}
                    disabled={ccSaving}
                    className="px-4 py-2 text-sm font-semibold border border-gray-200 rounded-lg hover:bg-gray-50"
                  >
                    Indietro
                  </button>
                  <button
                    onClick={() => submitContattato(true)}
                    disabled={ccSaving || !nota.trim()}
                    className="flex items-center gap-2 px-5 py-2 bg-brand hover:bg-brand-dark text-text font-semibold text-sm rounded-lg transition-colors disabled:opacity-50"
                  >
                    {ccSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                    Salva nota
                  </button>
                </div>
              </>
            )}

            {ccModal.step === "undo" && (
              <>
                <p className="text-sm text-text">
                  Contattato il {new Date(ccModal.contact.contattato_at!).toLocaleDateString("it-IT")}.
                  Vuoi annullare e rimuoverlo dai clienti contattati?
                </p>
                {ccModal.contact.ha_comprato && (
                  <p className="text-xs text-text-muted">
                    Nota: avendo un acquisto, resterà comunque tra i clienti contattati.
                  </p>
                )}
                <div className="flex gap-3 justify-end">
                  <button
                    onClick={closeContattato}
                    disabled={ccSaving}
                    className="px-4 py-2 text-sm font-semibold border border-gray-200 rounded-lg hover:bg-gray-50"
                  >
                    Chiudi
                  </button>
                  <button
                    onClick={() => submitContattato(false)}
                    disabled={ccSaving}
                    className="flex items-center gap-2 px-5 py-2 bg-red-500 hover:bg-red-600 text-white font-semibold text-sm rounded-lg transition-colors disabled:opacity-50"
                  >
                    {ccSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                    Annulla contattato
                  </button>
                </div>
              </>
            )}

            {ccError && <p className="text-xs text-red-600">{ccError}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
