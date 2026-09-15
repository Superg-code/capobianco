import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { sendEmail } from "@/lib/email";
import { getApCount } from "@/lib/ap";

const MESSAGES = [
  (n: number) =>
    `Lo so, è lunedì. Ma abbiamo <strong>${n}</strong> contatti ad alto potenziale che aspettano solo te — il CRM ti aspetta 🚜`,
  (n: number) =>
    `Buongiorno! Il caffè può aspettare, i <strong>${n}</strong> contatti AP no. Si parte!`,
  (n: number) =>
    `Weekend finito, si torna in campo: <strong>${n}</strong> contatti ad alto potenziale ti stanno guardando dal CRM 👀`,
  (n: number) =>
    `Lunedì è dura per tutti, tranne che per i <strong>${n}</strong> contatti AP che ti aspettano — quelli non vedono l'ora.`,
  (n: number) =>
    `Sveglia! <strong>${n}</strong> contatti ad alto potenziale sono già in cima alla lista. Il resto della settimana può aspettare, questi no.`,
];

export async function GET(req: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization") ?? "";
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
  }

  const apCount = await getApCount();
  if (apCount === 0) {
    return NextResponse.json({ skipped: true, apCount: 0 });
  }

  const { data: salespeople } = await supabase
    .from("users")
    .select("email, name")
    .in("role", ["salesperson"]);

  const message = MESSAGES[Math.floor(Math.random() * MESSAGES.length)](apCount);

  const results = await Promise.all(
    (salespeople ?? []).map(async (sp) => {
      const result = await sendEmail({
        to: sp.email,
        subject: `${apCount} contatti ad alto potenziale ti aspettano`,
        html: `
          <div style="font-family:sans-serif;max-width:480px">
            <p>Ciao <strong>${sp.name}</strong>,</p>
            <p>${message}</p>
            <p style="margin-top:20px;color:#888;font-size:12px">Capobianco CRM</p>
          </div>
        `,
      });
      if (!result.sent) {
        console.error(`[weekly-ap-digest] Email fallita a ${sp.email}:`, result.error);
      }
      return { to: sp.email, sent: result.sent };
    })
  );

  return NextResponse.json({
    skipped: false,
    apCount,
    sent: results.filter((r) => r.sent).length,
    failed: results.filter((r) => !r.sent).length,
  });
}
