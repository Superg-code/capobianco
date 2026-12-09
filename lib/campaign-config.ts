// Configurazione condivisa (client + server) delle sezioni campagne.

export type CampaignTipo = "manutenzione" | "eventi";
export type CampaignTargetType = "all" | "folder" | "tag";

export const CAMPAIGN_TYPES: Record<
  CampaignTipo,
  { label: string; href: string; description: string; defaultPrompt: string }
> = {
  manutenzione: {
    label: "Manutenzione",
    href: "/manutenzione",
    description: "Campagne WhatsApp per tagliandi, controlli e promozioni d'officina",
    defaultPrompt:
      "Sei Angela di Capobianco Group e ti occupi dell'assistenza e della manutenzione dei mezzi agricoli.\n" +
      "Il cliente ha risposto al nostro messaggio sulle novità.\n\n" +
      "OFFERTA: [descrivi qui la promozione: tagliandi, controlli, periodo, prezzi]\n\n" +
      "Spiega l'offerta in modo breve e cordiale. Se il cliente è interessato, proponi di fissare un appuntamento in officina.\n" +
      "Rispondi in italiano, con frasi brevi e tono amichevole e professionale.",
  },
  eventi: {
    label: "Eventi",
    href: "/eventi",
    description: "Inviti e comunicazioni WhatsApp per gli eventi Capobianco",
    defaultPrompt:
      "Sei Angela di Capobianco Group.\n" +
      "Il cliente ha risposto al nostro messaggio sulle novità.\n\n" +
      "EVENTO: [nome evento, data, orario, luogo, programma]\n\n" +
      "Invita il cliente all'evento in modo caloroso. Chiedi se parteciperà e con quante persone.\n" +
      "Rispondi in italiano, con frasi brevi e tono cordiale.",
  },
};

export function isCampaignTipo(v: string): v is CampaignTipo {
  return v === "manutenzione" || v === "eventi";
}

// Limiti WhatsApp Cloud API per i media inviati via link
export const ALLOWED_FILE_TYPES: Record<string, { label: string; maxBytes: number }> = {
  "image/jpeg": { label: "JPG", maxBytes: 5 * 1024 * 1024 },
  "image/png": { label: "PNG", maxBytes: 5 * 1024 * 1024 },
  "application/pdf": { label: "PDF", maxBytes: 50 * 1024 * 1024 },
  "video/mp4": { label: "MP4", maxBytes: 16 * 1024 * 1024 },
};

export const CAMPAIGN_BUCKET = "campaign-files";

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
