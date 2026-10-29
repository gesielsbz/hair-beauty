import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { fmtDate, fmtTime } from "@/lib/tz";
import { sendWhatsApp, withinServiceWindow } from "./send.server";

type Admin = SupabaseClient<Database>;
const MAX_ATTEMPTS = 5;
export const REMINDER_TEMPLATE = "lembrete_agendamento";

export async function processReminders(sb: Admin) {
  const now = new Date();
  const settings = (await sb.from("business_settings").select("*").limit(1).single()).data!;
  const ns = settings.notification_settings as { test_mode?: boolean; reminders_hours?: number[] };
  const test = ns.test_mode !== false;
  const enabledHours = new Set(ns.reminders_hours ?? [24, 2]);
  const { data: jobs } = await sb.from("notification_jobs")
    .select("*, appointments(id,status,start_at,customers(phone_e164,full_name),services(name),professionals(full_name))")
    .eq("status", "pending").lte("scheduled_at", now.toISOString()).lt("attempts", MAX_ATTEMPTS).order("scheduled_at").limit(50);
  let sent = 0, skipped = 0, failed = 0;
  for (const j of jobs ?? []) {
    // claim: only one worker moves attempts from N to N+1
    const claim = await sb.from("notification_jobs").update({ attempts: j.attempts + 1 }).eq("id", j.id).eq("attempts", j.attempts).eq("status", "pending").select("id");
    if (!claim.data?.length) continue;
    const a = j.appointments;
    const hours = j.notification_type === "reminder_24h" ? 24 : j.notification_type === "reminder_2h" ? 2 : null;
    if (!a || !["pending", "confirmed"].includes(a.status) || new Date(a.start_at) < now || (hours && !enabledHours.has(hours))) {
      await sb.from("notification_jobs").update({ status: "skipped" }).eq("id", j.id); skipped++; continue;
    }
    const phone = a.customers?.phone_e164;
    if (!phone) { await sb.from("notification_jobs").update({ status: "skipped", last_error: "sem_telefone" }).eq("id", j.id); skipped++; continue; }
    const conv = (await sb.from("whatsapp_conversations").select("id,last_inbound_at").eq("phone_e164", phone).maybeSingle()).data;
    const params = [a.customers?.full_name ?? "", a.services?.name ?? "", fmtDate(a.start_at), fmtTime(a.start_at)];
    // outside the 24h window Meta requires an approved template
    const payload = withinServiceWindow(conv?.last_inbound_at, now)
      ? { type: "text" as const, text: `Lembrete: ${params[1]} com ${a.professionals?.full_name} em ${params[2]} às ${params[3]}. Responda *menu* para reagendar ou cancelar.` }
      : { type: "template" as const, name: REMINDER_TEMPLATE, params };
    const res = await sendWhatsApp(phone, payload, { test });
    if (res.ok) {
      await sb.from("notification_jobs").update({ status: "sent", sent_at: now.toISOString(), last_error: res.test ? "modo_teste" : null }).eq("id", j.id);
      if (conv) await sb.from("whatsapp_messages").insert({ conversation_id: conv.id, provider_message_id: res.id, direction: "outbound", message_type: payload.type, content_summary: `Lembrete ${j.notification_type}`, delivery_status: res.test ? "simulated" : "accepted", is_test: res.test });
      sent++;
    } else {
      const final = j.attempts + 1 >= MAX_ATTEMPTS || (res.status >= 400 && res.status < 500 && res.status !== 429);
      await sb.from("notification_jobs").update({ status: final ? "failed" : "pending", last_error: `${res.status} ${res.error}`.slice(0, 300) }).eq("id", j.id);
      failed++;
    }
  }
  return { sent, skipped, failed };
}
