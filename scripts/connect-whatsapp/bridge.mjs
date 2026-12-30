/** Dedicated Node.js process only; never import this file into the Agenda web runtime. */
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

export function readBridgeConfig(env) {
  const agenda = new URL(env.AGENDA_URL || "https://hair-beauty.lovable.app");
  if (
    agenda.protocol !== "https:" ||
    agenda.username ||
    agenda.password ||
    agenda.pathname !== "/" ||
    agenda.search ||
    agenda.hash
  )
    throw new Error("invalid_agenda_url");
  const local = new URL(env.CONNECT_WHATSAPP_LOCAL_URL || "http://127.0.0.1:3000");
  if (
    local.protocol !== "http:" ||
    !["127.0.0.1", "localhost", "[::1]"].includes(local.hostname) ||
    local.username ||
    local.password ||
    local.pathname !== "/" ||
    local.search ||
    local.hash
  )
    throw new Error("local_service_must_be_loopback");
  const token = env.CONNECT_WHATSAPP_BRIDGE_TOKEN;
  if (!token || token.length < 32) throw new Error("bridge_token_required");
  return {
    agenda: agenda.origin,
    local: local.origin,
    token,
    directory: resolve(env.AGENDA_BRIDGE_DATA_DIR || ".agenda-bridge"),
  };
}
export function normalizeEvent(event, startedAt) {
  if (event.type !== "message" || !event.message) return null;
  const m = event.message;
  if (!m.id || !Number.isFinite(m.timestamp)) return null;
  if (m.fromMe) {
    const status = m.status === "error" ? "failed" : m.status;
    return ["sent", "delivered", "read", "failed"].includes(status)
      ? { kind: "status", id: m.id, status, timestamp: m.timestamp }
      : null;
  }
  const match = /^(\d{8,15})@s\.whatsapp\.net$/.exec(event.chatId || "");
  if (!match || m.placeholder || m.edited || !m.text?.trim() || m.timestamp < startedAt)
    return null;
  return {
    kind: "message",
    id: m.id,
    phone: "+" + match[1],
    text: m.text.slice(0, 4096),
    timestamp: m.timestamp,
  };
}
export function eventKey(event) {
  return createHash("sha256")
    .update(
      JSON.stringify(
        event.kind === "message"
          ? [event.kind, event.id]
          : [event.kind, event.id, event.status, event.timestamp],
      ),
    )
    .digest("hex");
}
export function linkRequestForLocal(request) {
  if (request.method === "cancel") return { path: "/api/session/cancel", body: {} };
  return {
    path: "/api/session/link",
    body: request.method === "qr" ? { method: "qr" } : { method: "code", phone: request.phone },
  };
}
export function interruptedResult(job) {
  return {
    action: "result",
    id: job.id,
    claim: job.claim,
    status: "unknown",
    error: "send_outcome_unknown_review_required",
    timestamp: Date.now(),
  };
}
export async function* sseEvents(body) {
  let pending = "";
  const decoder = new TextDecoder();
  for await (const chunk of body) {
    pending = (pending + decoder.decode(chunk, { stream: true })).replace(/\r\n/g, "\n");
    if (pending.length > 512 * 1024) throw new Error("event_too_large");
    let end;
    while ((end = pending.indexOf("\n\n")) >= 0) {
      const block = pending.slice(0, end);
      pending = pending.slice(end + 2);
      const text = block
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart())
        .join("\n");
      if (text) yield JSON.parse(text);
    }
  }
}
async function jsonResponse(response) {
  if (!response.ok) throw new Error("http_" + response.status);
  const reader = response.body.getReader();
  let bytes = 0,
    text = "";
  const decoder = new TextDecoder();
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    bytes += chunk.value.byteLength;
    if (bytes > 512 * 1024) {
      await reader.cancel();
      throw new Error("response_too_large");
    }
    text += decoder.decode(chunk.value, { stream: true });
  }
  return JSON.parse(text + decoder.decode());
}
export async function runBridge(config) {
  await mkdir(config.directory, { recursive: true, mode: 0o700 });
  const file = join(config.directory, "journal.json");
  let state;
  try {
    state = JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw new Error("journal_unreadable");
    state = { startedAt: Date.now(), events: {}, active: null };
  }
  // All journal writes are serialized within this dedicated process, never in the web runtime.
  let writes = Promise.resolve();
  function mutate(fn) {
    writes = writes.then(async () => {
      fn(state);
      await writeFile(file + ".tmp", JSON.stringify(state), { mode: 0o600 });
      await rename(file + ".tmp", file);
    });
    return writes;
  }
  await mutate(() => {});
  const cloud = async (body) =>
    jsonResponse(
      await fetch(config.agenda + "/api/public/whatsapp/connect", {
        method: "POST",
        headers: { Authorization: "Bearer " + config.token, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        redirect: "error",
        signal: AbortSignal.timeout(20_000),
      }),
    );
  const local = async (path, body) => {
    const response = await fetch(config.local + path, {
      method: body ? "POST" : "GET",
      headers: body ? { Origin: config.local, "Content-Type": "application/json" } : {},
      ...(body ? { body: JSON.stringify(body) } : {}),
      redirect: "error",
      signal: AbortSignal.timeout(35_000),
    });
    if (!response.ok) {
      let code = "http_" + response.status;
      try {
        const payload = await response.json();
        if (typeof payload?.error?.code === "string") code = payload.error.code.slice(0, 100);
      } catch {
        /* A resposta local pode não ser JSON; não registrar seu conteúdo. */
      }
      throw new Error(code);
    }
    return jsonResponse(response);
  };
  async function storeEvent(raw) {
    const event = normalizeEvent(raw, state.startedAt);
    if (!event) return;
    await mutate((s) => {
      if (Object.keys(s.events).length >= 1000) throw new Error("journal_full");
      s.events[eventKey(event)] = event;
    });
  }
  let connection = "offline";
  let snapshot = null;
  async function reportConnection(next) {
    connection = next.status;
    snapshot = next;
    await cloud({ action: "connection", connection: next });
  }
  async function runLink(request) {
    try {
      if (request.method === "cancel") await local("/api/session/cancel", {});
      else
        await local(
          "/api/session/link",
          request.method === "qr" ? { method: "qr" } : { method: "code", phone: request.phone },
        );
    } catch (error) {
      const reason = error instanceof Error ? error.message.slice(0, 100) : "link_failed";
      await cloud({
        action: "connection",
        connection: {
          status: "error",
          linked: false,
          qr: null,
          pairingCode: null,
          linkExpiresAt: null,
          retryAt: null,
          user: null,
          reason,
        },
      });
    }
  }
  async function events() {
    while (true) {
      try {
        const response = await fetch(config.local + "/api/events", {
          redirect: "error",
          signal: AbortSignal.timeout(90_000),
        });
        if (!response.ok || !response.body) throw new Error("local_event_stream_failed");
        for await (const event of sseEvents(response.body)) {
          if (event.connection) await reportConnection(event.connection);
          if (event.type === "message") await storeEvent(event);
          if (event.type === "snapshot") {
            // Recover service-buffered messages since first installation; older history never enters the bot.
            for (const chat of event.chats || []) {
              if (chat.isGroup || chat.lastActivity < state.startedAt) continue;
              const history = await local("/api/messages?chatId=" + encodeURIComponent(chat.id));
              for (const message of history.messages || [])
                await storeEvent({ type: "message", chatId: chat.id, message });
            }
          }
        }
      } catch {
        connection = "offline";
        console.error("Ponte: conexão local interrompida; nova tentativa em 5 segundos.");
      }
      await delay(5000);
    }
  }
  async function outbound() {
    if (state.active) {
      if (!state.active.result)
        await mutate((s) => {
          s.active.result = interruptedResult(s.active.job);
        });
      await cloud(state.active.result);
      await mutate((s) => {
        s.active = null;
      });
      return;
    }
    if (connection !== "connected") return;
    const pulled = await cloud({ action: "pull" });
    const job = pulled.job;
    if (!job) return;
    await mutate((s) => {
      s.active = { job, result: null };
    });
    // Once a send starts, never resend automatically if its outcome is ambiguous.
    let chat;
    try {
      chat = await local("/api/chats", { phone: job.phone });
    } catch {
      await mutate((s) => {
        s.active.result = {
          action: "result",
          id: job.id,
          claim: job.claim,
          status: "failed",
          error: "start_chat_failed",
          timestamp: Date.now(),
        };
      });
      return;
    }
    try {
      const sent = await local("/api/messages", { chatId: chat.chatId, text: job.text });
      if (!sent.message?.id) throw new Error("missing_message_id");
      await mutate((s) => {
        s.active.result = {
          action: "result",
          id: job.id,
          claim: job.claim,
          status: "sent",
          remoteId: sent.message.id,
          timestamp: sent.message.timestamp || Date.now(),
        };
      });
    } catch {
      await mutate((s) => {
        s.active.result = interruptedResult(job);
      });
    }
  }
  async function pump() {
    let heartbeatAt = 0;
    while (true) {
      try {
        if (Date.now() - heartbeatAt > 10_000) {
          await cloud({
            action: "heartbeat",
            status: connection,
            ...(snapshot ? { connection: snapshot } : {}),
          });
          heartbeatAt = Date.now();
        }
        for (const [key, event] of Object.entries(state.events).slice(0, 10)) {
          await cloud({ action: "event", event });
          await mutate((s) => {
            delete s.events[key];
          });
        }
        await cloud({ action: "process" });
        const link = await cloud({ action: "link" });
        if (link.request) await runLink(link.request);
        await outbound();
      } catch {
        console.error("Ponte: tarefa preservada; nova tentativa em 2 segundos.");
      }
      await delay(2000);
    }
  }
  console.log("Ponte Agenda iniciada. Conteúdos e credenciais não são registrados no terminal.");
  await Promise.all([events(), pump()]);
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runBridge(readBridgeConfig(process.env)).catch(() => {
    console.error(
      "Não foi possível iniciar a ponte; verifique configuração e armazenamento privado.",
    );
    process.exitCode = 1;
  });
}
