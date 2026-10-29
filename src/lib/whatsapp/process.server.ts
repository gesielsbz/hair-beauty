import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { normalizePhone } from "@/lib/phone";
import { handleInbound } from "./bot.server";
import { statusRank } from "./status";

type Admin = SupabaseClient<Database>;
type Row = Database["public"]["Tables"]["whatsapp_webhook_events"]["Row"];

interface MetaValue {
  messages?: { id: string; from: string; type: string; text?: { body: string }; interactive?: { button_reply?: { title: string }; list_reply?: { title: string } } }[];
  contacts?: { profile?: { name?: string } }[];
  statuses?: { id: string; status: string; errors?: { code: number }[] }[];
}

/** Processes one stored webhook event. Returns true when complete, false when it should stay pending. */
export async function processEvent(sb: Admin, row: Row): Promise<boolean> {
  const value = ((row.payload as { entry?: { changes?: { value: MetaValue }[] }[] }).entry?.[0]?.changes?.[0]?.value ?? {}) as MetaValue;
  if (row.event === "whatsapp.message") {
    for (const m of value.messages ?? []) {
      const phone = normalizePhone("+" + m.from);
      if (!phone) continue;
      const text = m.text?.body ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "";
      if (!text) continue;
      const settings = (await sb.from("business_settings").select("notification_settings").limit(1).single()).data;
      const test = Boolean((settings?.notification_settings as { test_mode?: boolean } | null)?.test_mode);
      await handleInbound(sb, { phone, text, providerMessageId: m.id, profileName: value.contacts?.[0]?.profile?.name, test });
    }
    return true;
  }
  if (row.event === "whatsapp.status") {
    let allMatched = true;
    for (const s of value.statuses ?? []) {
      const msg = (await sb.from("whatsapp_messages").select("id, delivery_status").eq("provider_message_id", s.id).maybeSingle()).data;
      if (!msg) { allMatched = false; continue; }
      if (statusRank(s.status) > statusRank(msg.delivery_status) || s.status === "failed") {
        await sb.from("whatsapp_messages").update({ delivery_status: s.status, error_code: s.errors?.[0]?.code ? String(s.errors[0].code) : null }).eq("id", msg.id);
      }
    }
    return allMatched;
  }
  return true; // other events stored and acknowledged
}

/** Retries a bounded, fair batch of pending events (fewest attempts first). */
export async function recoverPending(sb: Admin, limit = 5) {
  const { data } = await sb.from("whatsapp_webhook_events").select("*").is("processed_at", null).lt("attempts", 10)
    .lt("received_at", new Date(Date.now() - 30_000).toISOString()).order("attempts").order("received_at").limit(limit);
  for (const row of data ?? []) await runEvent(sb, row);
}

export async function runEvent(sb: Admin, row: Row) {
  try {
    const done = await processEvent(sb, row);
    await sb.from("whatsapp_webhook_events").update(done
      ? { processed_at: new Date().toISOString(), processing_error: null, attempts: row.attempts + 1 }
      : { processing_error: "aguardando_mensagem_original", attempts: row.attempts + 1 }).eq("id", row.id);
    return true;
  } catch (e) {
    await sb.from("whatsapp_webhook_events").update({ processing_error: (e instanceof Error ? e.message : "erro").slice(0, 200), attempts: row.attempts + 1 }).eq("id", row.id);
    return false;
  }
}
