import { MessageCircle } from "lucide-react";
import { TEMPLATE_NOVITA } from "@/lib/whatsapp-templates";

export default function TemplatePreview({ note }: { note?: string }) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 p-5">
      <div className="flex items-center gap-2 mb-3">
        <MessageCircle className="w-4 h-4 text-[#25D366]" />
        <h2 className="font-heading font-semibold text-text text-sm">Primo messaggio (template WhatsApp)</h2>
        <code className="ml-auto text-xs text-text-muted">{TEMPLATE_NOVITA.name}</code>
      </div>
      <div className="bg-[#e7fbe9] border border-green-100 rounded-lg px-4 py-3 text-sm text-text max-w-md">
        {TEMPLATE_NOVITA.body}
      </div>
      {note && <p className="text-xs text-text-muted mt-3">{note}</p>}
    </div>
  );
}
