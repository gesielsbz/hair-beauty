import { test } from "node:test";
import assert from "node:assert/strict";
import {
  readBridgeConfig,
  normalizeEvent,
  eventKey,
  interruptedResult,
  linkRequestForLocal,
  sseEvents,
} from "./bridge.mjs";
const env = { CONNECT_WHATSAPP_BRIDGE_TOKEN: "fixture-only-not-a-real-key-1234567890" };
const message = {
  id: "ZZTEST-message",
  fromMe: false,
  text: "oi",
  timestamp: 2000,
  placeholder: false,
  edited: false,
};
test("serviço fica apenas em loopback e destino Agenda exige HTTPS", () => {
  assert.equal(readBridgeConfig(env).local, "http://127.0.0.1:3000");
  assert.throws(() =>
    readBridgeConfig({ ...env, CONNECT_WHATSAPP_LOCAL_URL: "https://server.invalid" }),
  );
  assert.throws(() => readBridgeConfig({ ...env, AGENDA_URL: "http://server.invalid" }));
  assert.throws(() =>
    readBridgeConfig({ ...env, CONNECT_WHATSAPP_LOCAL_URL: "http://127.0.0.1:3000/proxy" }),
  );
});
test("encaminha só texto individual com telefone explícito e ignora histórico antigo", () => {
  const raw = { type: "message", chatId: "5511999990000@s.whatsapp.net", message };
  assert.deepEqual(normalizeEvent(raw, 1000), {
    kind: "message",
    id: message.id,
    phone: "+5511999990000",
    text: "oi",
    timestamp: 2000,
  });
  assert.equal(normalizeEvent(raw, 3000), null);
  assert.equal(normalizeEvent({ ...raw, chatId: "123@g.us" }, 1000), null);
  assert.equal(normalizeEvent({ ...raw, chatId: "12345678@lid" }, 1000), null);
  assert.equal(normalizeEvent({ ...raw, message: { ...message, placeholder: true } }, 1000), null);
  assert.equal(normalizeEvent({ ...raw, message: { ...message, edited: true } }, 1000), null);
});
test("mensagens repetidas têm identidade estável e recibos preservam transições", () => {
  const base = { kind: "message", id: "id", text: "oi" };
  assert.equal(eventKey(base), eventKey({ ...base, text: "outro" }));
  assert.notEqual(
    eventKey({ kind: "status", id: "id", status: "sent", timestamp: 1 }),
    eventKey({ kind: "status", id: "id", status: "read", timestamp: 1 }),
  );
});
test("interrupção mantém resultado desconhecido, sem transformar em falha reenviável", () => {
  assert.equal(interruptedResult({ id: "id", claim: "claim" }).status, "unknown");
});
test("converte erro de entrega sem tratar mensagem enviada como recebida", () => {
  assert.equal(
    normalizeEvent(
      {
        type: "message",
        chatId: "5511999990000@s.whatsapp.net",
        message: { ...message, fromMe: true, status: "error" },
      },
      1000,
    ).status,
    "failed",
  );
});
test("lê eventos fragmentados e heartbeat SSE sem perder mensagem", async () => {
  const chunks = [": ping\r", "\n\r\n", 'data: {"type":', '"connection"}\r', "\n\r\n"];
  const encoder = new TextEncoder();
  const events = [];
  for await (const event of sseEvents(
    (async function* () {
      for (const chunk of chunks) yield encoder.encode(chunk);
    })(),
  ))
    events.push(event);
  assert.deepEqual(events, [{ type: "connection" }]);
});

test("converte QR, código e cancelamento para as rotas locais protegidas", () => {
  assert.deepEqual(linkRequestForLocal({ method: "qr" }), {
    path: "/api/session/link",
    body: { method: "qr" },
  });
  assert.deepEqual(linkRequestForLocal({ method: "code", phone: "+5511999990000" }), {
    path: "/api/session/link",
    body: { method: "code", phone: "+5511999990000" },
  });
  assert.deepEqual(linkRequestForLocal({ method: "cancel" }), {
    path: "/api/session/cancel",
    body: {},
  });
});
