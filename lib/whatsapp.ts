// Invio diretto tramite WhatsApp Cloud API (Meta).

const GRAPH_VERSION = "v21.0";

/** Normalizza un telefono CRM ("+39 388 385 6494") in E.164 senza "+" ("393883856494"). */
export function toWaPhone(phone: string): string | null {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length <= 10) digits = "39" + digits;
  return digits.length >= 11 ? digits : null;
}

export async function sendWaTemplate(
  to: string,
  templateName: string,
  language: string
): Promise<{ ok: true; messageId: string | null } | { ok: false; error: string }> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneId) return { ok: false, error: "Credenziali WhatsApp mancanti" };

  try {
    const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: { name: templateName, language: { code: language } },
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: data?.error?.message ?? `HTTP ${res.status}` };
    }
    return { ok: true, messageId: data?.messages?.[0]?.id ?? null };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Errore di rete" };
  }
}
