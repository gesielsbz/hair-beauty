import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertActiveAdmin } from "@/lib/staff-access";
import { connectBridgeIsOnline, connectConnection, connectIsOnline } from "./connect-contract";

export const getConnectStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertActiveAdmin(context);
    const result = await context.supabase
      .from("connect_whatsapp_state")
      .select("enabled,last_seen_at,connection_status,link_request,connection_snapshot")
      .single();
    if (result.error) throw new Error("Não foi possível consultar a ponte.");
    const reviews = await context.supabase
      .from("connect_whatsapp_inbox")
      .select("id", { count: "exact", head: true })
      .eq("status", "needs_review");
    const unknown = await context.supabase
      .from("connect_whatsapp_outbox")
      .select("id", { count: "exact", head: true })
      .eq("status", "unknown");
    if (reviews.error || unknown.error)
      throw new Error("Não foi possível consultar as pendências.");
    const snapshot = result.data.connection_snapshot
      ? connectConnection.safeParse(result.data.connection_snapshot)
      : null;
    return {
      enabled: result.data.enabled,
      last_seen_at: result.data.last_seen_at,
      connection_status: result.data.connection_status,
      connection: snapshot?.success ? snapshot.data : null,
      linkPending: result.data.link_request !== null,
      configured: !!process.env["CONNECT_WHATSAPP_BRIDGE_TOKEN"],
      bridgeOnline: connectBridgeIsOnline(result.data.last_seen_at),
      online: connectIsOnline(result.data.last_seen_at, result.data.connection_status),
      reviews: (reviews.count ?? 0) + (unknown.count ?? 0),
    };
  });

async function bridgeAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const state = await supabaseAdmin.from("connect_whatsapp_state").select("last_seen_at").single();
  if (state.error) throw new Error("Não foi possível consultar a ponte.");
  if (!connectBridgeIsOnline(state.data?.last_seen_at))
    throw new Error("A ponte está offline. Inicie-a no servidor antes de vincular o aparelho.");
  return supabaseAdmin;
}

const linkInput = z.discriminatedUnion("method", [
  z.object({ method: z.literal("qr") }),
  z.object({ method: z.literal("code"), phone: z.string().regex(/^\+[1-9]\d{7,14}$/) }),
]);

export const requestConnectLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => linkInput.parse(value))
  .handler(async ({ context, data }) => {
    await assertActiveAdmin(context);
    if (!process.env["CONNECT_WHATSAPP_BRIDGE_TOKEN"])
      throw new Error("Configure a chave da ponte antes de vincular o aparelho.");
    const supabaseAdmin = await bridgeAdmin();
    const command = { id: crypto.randomUUID(), ...data };
    const saved = await supabaseAdmin
      .from("connect_whatsapp_state")
      .update({ link_request: command })
      .eq("singleton", true);
    if (saved.error) throw new Error("Não foi possível solicitar o vínculo.");
    return { ok: true };
  });

export const cancelConnectLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertActiveAdmin(context);
    const supabaseAdmin = await bridgeAdmin();
    const saved = await supabaseAdmin
      .from("connect_whatsapp_state")
      .update({ link_request: { id: crypto.randomUUID(), method: "cancel" } })
      .eq("singleton", true);
    if (saved.error) throw new Error("Não foi possível cancelar o vínculo.");
    return { ok: true };
  });

export const setConnectEnabled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({ enabled: z.boolean() }).parse(value))
  .handler(async ({ context, data }) => {
    await assertActiveAdmin(context);
    if (data.enabled && !process.env["CONNECT_WHATSAPP_BRIDGE_TOKEN"])
      throw new Error("Configure a chave da ponte antes de ativar.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const saved = await supabaseAdmin
      .from("connect_whatsapp_state")
      .update({ enabled: data.enabled })
      .eq("singleton", true);
    if (saved.error) throw new Error("Não foi possível alterar a conexão.");
    return { ok: true };
  });
