import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertActiveAdmin } from "@/lib/staff-access";
import { connectIsOnline } from "./connect-contract";

export const getConnectStatus = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await assertActiveAdmin(context);
  const result = await context.supabase.from("connect_whatsapp_state").select("enabled,last_seen_at,connection_status").single();
  if (result.error) throw new Error("Não foi possível consultar a ponte.");
  const reviews = await context.supabase.from("connect_whatsapp_inbox").select("id", { count: "exact", head: true }).eq("status", "needs_review");
  const unknown = await context.supabase.from("connect_whatsapp_outbox").select("id", { count: "exact", head: true }).eq("status", "unknown");
  if (reviews.error || unknown.error) throw new Error("Não foi possível consultar as pendências.");
  return { ...result.data, configured: !!process.env["CONNECT_WHATSAPP_BRIDGE_TOKEN"], online: connectIsOnline(result.data.last_seen_at, result.data.connection_status), reviews: (reviews.count ?? 0) + (unknown.count ?? 0) };
});
export const setConnectEnabled = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({ enabled: z.boolean() }).parse(value))
  .handler(async ({ context, data }) => {
    await assertActiveAdmin(context);
    if (data.enabled && !process.env["CONNECT_WHATSAPP_BRIDGE_TOKEN"]) throw new Error("Configure a chave da ponte antes de ativar.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const saved = await supabaseAdmin.from("connect_whatsapp_state").update({ enabled: data.enabled }).eq("singleton", true);
    if (saved.error) throw new Error("Não foi possível alterar a conexão.");
    return { ok: true };
  });
