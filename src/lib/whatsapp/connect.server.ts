import { timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { connectLinkCommand, connectRequest, type ConnectRequest } from "./connect-contract";

type Admin = SupabaseClient<Database>;
export function authenticateConnect(request: Request, secret: string | undefined) {
  if (!secret || secret.length < 32) return new Response("Ponte não configurada", { status: 503 });
  const auth = request.headers.get("authorization") ?? "";
  const received = Buffer.from(auth);
  const expected = Buffer.from(`Bearer ${secret}`);
  if (received.length !== expected.length || !timingSafeEqual(received, expected))
    return new Response("Não autorizado", { status: 401 });
  return null;
}
export async function readConnectRequest(request: Request): Promise<ConnectRequest> {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    throw new Error("invalid_request");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("invalid_request");
  let size = 0,
    text = "";
  const decoder = new TextDecoder();
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 24 * 1024) {
        await reader.cancel();
        throw new Error("payload_too_large");
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    return connectRequest.parse(JSON.parse(text + decoder.decode()));
  } finally {
    reader.releaseLock();
  }
}
function checked(error: { message: string } | null) {
  if (error) throw new Error("Falha ao persistir a ponte.");
}

/** One bounded durable item per call; interrupted bot work is retained for operator review, never blindly replayed. */
export async function processConnectInbox(sb: Admin) {
  const claimed = await sb.rpc("claim_connect_whatsapp_inbound");
  checked(claimed.error);
  const row = claimed.data?.[0];
  if (!row) return;
  try {
    const parsed = connectRequest.parse({ action: "event", event: row.payload });
    if (parsed.action !== "event") return;
    const event = parsed.event;
    if (event.kind === "status") {
      const queued = await sb
        .from("connect_whatsapp_outbox")
        .select("id,claim_token")
        .eq("remote_id", event.id)
        .maybeSingle();
      checked(queued.error);
      if (!queued.data?.claim_token) {
        const ignored = await sb
          .from("connect_whatsapp_inbox")
          .update({
            status: "ignored",
            error: "status_without_app_message",
            processed_at: new Date().toISOString(),
          })
          .eq("id", row.id);
        checked(ignored.error);
        return;
      }
      const result = await sb.rpc("finish_connect_whatsapp_send", {
        _id: queued.data.id,
        _claim: queued.data.claim_token,
        _status: event.status,
        _at: new Date(event.timestamp).toISOString(),
      });
      checked(result.error);
      if (!result.data) throw new Error("status_not_applied");
    } else {
      const prior = await sb
        .from("whatsapp_messages")
        .select("id")
        .eq("provider_message_id", `connect-in:${event.id}`)
        .maybeSingle();
      checked(prior.error);
      if (prior.data) throw new Error("inbound_already_started_review_required");
      const { handleInbound } = await import("./bot.server");
      await handleInbound(sb, {
        phone: event.phone,
        text: event.text,
        providerMessageId: `connect-in:${event.id}`,
        test: false,
        provider: "connect",
      });
    }
    const done = await sb
      .from("connect_whatsapp_inbox")
      .update({ status: "done", processed_at: new Date().toISOString(), error: null })
      .eq("id", row.id);
    checked(done.error);
  } catch {
    const failed = await sb
      .from("connect_whatsapp_inbox")
      .update({ status: "needs_review", error: "processing_failed_review_required" })
      .eq("id", row.id);
    checked(failed.error);
  }
}

export async function handleConnectRequest(sb: Admin, data: ConnectRequest) {
  if (data.action === "heartbeat") {
    const updated = await sb
      .from("connect_whatsapp_state")
      .update({
        last_seen_at: new Date().toISOString(),
        connection_status: data.status,
        ...(data.connection ? { connection_snapshot: data.connection } : {}),
      })
      .eq("singleton", true);
    checked(updated.error);
    return { ok: true };
  }
  if (data.action === "connection") {
    const updated = await sb
      .from("connect_whatsapp_state")
      .update({
        last_seen_at: new Date().toISOString(),
        connection_status: data.connection.status,
        connection_snapshot: data.connection,
      })
      .eq("singleton", true);
    checked(updated.error);
    return { ok: true };
  }
  if (data.action === "link") {
    const claimed = await sb.rpc("claim_connect_whatsapp_link");
    checked(claimed.error);
    const request = claimed.data ? connectLinkCommand.parse(claimed.data) : null;
    return { ok: true, request };
  }
  if (data.action === "event") {
    const event = data.event;
    const key =
      event.kind === "message"
        ? `message:${event.id}`
        : `status:${event.id}:${event.status}:${event.timestamp}`;
    const inserted = await sb
      .from("connect_whatsapp_inbox")
      .upsert(
        { event_key: key, payload: event, phone: event.kind === "message" ? event.phone : null },
        { onConflict: "event_key", ignoreDuplicates: true },
      );
    checked(inserted.error);
    // Durable receipt only. Processing is a separate request so a bot failure cannot lose an event.
    return { ok: true, stored: true };
  }
  if (data.action === "pull") {
    const claimed = await sb.rpc("claim_connect_whatsapp_send");
    checked(claimed.error);
    const item = claimed.data?.[0];
    return {
      ok: true,
      job: item
        ? { id: item.id, claim: item.claim_token, phone: item.phone, text: item.body }
        : null,
    };
  }
  if (data.action === "process") {
    await processConnectInbox(sb);
    return { ok: true };
  }
  const finished = await sb.rpc("finish_connect_whatsapp_send", {
    _id: data.id,
    _claim: data.claim,
    _status: data.status,
    _remote: data.remoteId ?? undefined,
    _error: data.error ?? undefined,
    _at: new Date(data.timestamp).toISOString(),
  });
  checked(finished.error);
  if (!finished.data) throw new Error("invalid_claim");
  // Apply callbacks that arrived before the sender saved its remote id, including previously unmatched ones.
  if (data.remoteId) {
    const early = await sb
      .from("connect_whatsapp_inbox")
      .select("payload")
      .eq("payload->>kind", "status")
      .eq("payload->>id", data.remoteId)
      .order("received_at")
      .limit(100);
    checked(early.error);
    for (const row of early.data ?? []) {
      const parsed = connectRequest.safeParse({ action: "event", event: row.payload });
      if (parsed.success && parsed.data.action === "event" && parsed.data.event.kind === "status") {
        const event = parsed.data.event;
        const applied = await sb.rpc("finish_connect_whatsapp_send", {
          _id: data.id,
          _claim: data.claim,
          _status: event.status,
          _at: new Date(event.timestamp).toISOString(),
        });
        checked(applied.error);
      }
    }
  }
  const saved = await sb
    .from("connect_whatsapp_outbox")
    .select("status,status_times")
    .eq("id", data.id)
    .single();
  checked(saved.error);
  return { ok: true, status: saved.data?.status, statusTimes: saved.data?.status_times };
}

export async function reconcileConnectMessage(sb: Admin, id: string | null) {
  if (!id?.startsWith("connect:")) return;
  const reconciled = await sb.rpc("reconcile_connect_whatsapp_message", { _id: id.slice(8) });
  checked(reconciled.error);
}
