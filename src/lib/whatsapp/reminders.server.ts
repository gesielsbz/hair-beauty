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
  const bridge = await sb.from("connect_whatsapp_state").select("enabled").single();
  if (bridge.error) throw new Error("Não foi possível consultar o serviço de WhatsApp.");
  const provider = bridge.data.enabled ? "connect" as const : "meta" as const;
  const enabledHours = new Set(ns.reminders_hours ?? [24, 2]);
  let pendingIds: string[] | undefined;
  if (provider === "connect") {
    const pending = await sb.rpc("connect_pending_reminder_ids");
    if (pending.error) throw new Error("Não foi possível selecionar os lembretes pendentes.");
    pendingIds = pending.data ?? [];
    if (!pendingIds.length) return { sent: 0, queued: 0, skipped: 0, failed: 0 };
  }
  let jobQuery = sb.from("notification_jobs")
    .select("*, appointments(id,status,start_at,customers(phone_e164,full_name),services(name),professionals(full_name))")
    .eq("status", "pending").lte("scheduled_at", now.toISOString()).lt("attempts", MAX_ATTEMPTS).order("scheduled_at").limit(provider === "connect" ? 10 : 50);
  if (pendingIds) jobQuery = jobQuery.in("id", pendingIds);
  const { data: jobs, error: jobsError } = await jobQuery;
  if (jobsError) throw jobsError;
  let sent = 0, skipped = 0, failed = 0, queued = 0;
  for (const j of jobs ?? []) {
    if (provider === "connect") {
      const existing = await sb.from("connect_whatsapp_outbox").select("id").eq("notification_job_id", j.id).maybeSingle();
      if (existing.error) throw new Error("Não foi possível consultar o lembrete na fila.");
      if (existing.data) { skipped++; continue; }
    }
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
    const payload = provider === "connect" || withinServiceWindow(conv?.last_inbound_at, now)
      ? { type: "text" as const, text: `Lembrete: ${params[1]} com ${a.professionals?.full_name} em ${params[2]} às ${params[3]}. Responda *menu* para reagendar ou cancelar.` }
      : { type: "template" as const, name: REMINDER_TEMPLATE, params };
    const res = await sendWhatsApp(phone, payload, { test, provider, notificationJobId: j.id });
    if (res.ok) {
      let jobSave = sb.from("notification_jobs").update({ status: res.queued ? "pending" : "sent", sent_at: res.queued ? null : now.toISOString(), last_error: res.test ? "modo_teste" : res.queued ? "na_fila_connect" : null }).eq("id", j.id);
      if (res.queued) jobSave = jobSave.eq("status", "pending"); // Do not overwrite an early send callback.
      const savedJob = await jobSave;
      if (savedJob.error) throw savedJob.error;
      if (conv) {
        const savedMessage = await sb.from("whatsapp_messages").insert({ conversation_id: conv.id, provider_message_id: res.id, direction: "outbound", message_type: payload.type, content_summary: `Lembrete ${j.notification_type}`, delivery_status: res.test ? "simulated" : res.queued ? "queued" : "accepted", is_test: res.test });
        if (savedMessage.error) throw savedMessage.error;
      }
      if (res.queued) {
        const { reconcileConnectMessage } = await import("./connect.server");
        await reconcileConnectMessage(sb, res.id);
      }
      if (res.queued) queued++; else sent++;
    } else {
      const final = j.attempts + 1 >= MAX_ATTEMPTS || (res.status >= 400 && res.status < 500 && res.status !== 429);
      await sb.from("notification_jobs").update({ status: final ? "failed" : "pending", last_error: `${res.status} ${res.error}`.slice(0, 300) }).eq("id", j.id);
      failed++;
    }
  }
  return { sent, queued, skipped, failed };
}
