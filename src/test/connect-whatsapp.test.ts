import { describe, it, expect, vi, afterEach } from "vitest";
import { connectEvent, connectIsOnline, connectLinkCommand } from "@/lib/whatsapp/connect-contract";
import {
  authenticateConnect,
  readConnectRequest,
  handleConnectRequest,
  reconcileConnectMessage,
} from "@/lib/whatsapp/connect.server";
import { sendWhatsApp } from "@/lib/whatsapp/send.server";

const fixtureToken = "fixture-only-not-a-real-key-1234567890";
const incoming = {
  kind: "message" as const,
  id: "ZZTEST-incoming",
  phone: "+5511999990000",
  text: "oi",
  timestamp: 1_800_000_000_000,
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe("autenticação e validação da ponte", () => {
  it("nega chamadas sem chave, com chave errada e configuração ausente", () => {
    expect(authenticateConnect(new Request("https://example.invalid"), fixtureToken)?.status).toBe(
      401,
    );
    expect(
      authenticateConnect(
        new Request("https://example.invalid", { headers: { Authorization: "Bearer wrong" } }),
        fixtureToken,
      )?.status,
    ).toBe(401);
    expect(authenticateConnect(new Request("https://example.invalid"), undefined)?.status).toBe(
      503,
    );
  });
  it("aceita apenas a chave compartilhada correta", () =>
    expect(
      authenticateConnect(
        new Request("https://example.invalid", {
          headers: { Authorization: `Bearer ${fixtureToken}` },
        }),
        fixtureToken,
      ),
    ).toBeNull());
  it("valida corpo e recusa telefone inválido", async () => {
    expect(connectEvent.safeParse({ ...incoming, phone: "123" }).success).toBe(false);
    const parsed = await readConnectRequest(
      new Request("https://example.invalid", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "event", event: incoming }),
      }),
    );
    expect(parsed).toEqual({ action: "event", event: incoming });
  });
  it("limita o corpo mesmo sem confiar em Content-Length", async () => {
    await expect(
      readConnectRequest(
        new Request("https://example.invalid", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "a".repeat(25 * 1024),
        }),
      ),
    ).rejects.toThrow("payload_too_large");
  });
  it("heartbeat antigo ou no futuro não indica conexão ativa", () => {
    const now = Date.parse("2030-01-01T12:00:00Z");
    expect(connectIsOnline("2030-01-01T11:59:30Z", "connected", now)).toBe(true);
    expect(connectIsOnline("2030-01-01T11:59:00Z", "connected", now)).toBe(false);
    expect(connectIsOnline("2030-01-01T12:00:01Z", "connected", now)).toBe(false);
    expect(connectIsOnline("2030-01-01T12:00:00Z", "offline", now)).toBe(false);
  });
});
describe("recebimento durável e envio", () => {
  it("usa a mesma chave idempotente para mensagem duplicada sem iniciar o bot na recepção", async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null });
    const rpc = vi.fn();
    const client = { from: vi.fn(() => ({ upsert })), rpc } as unknown as Parameters<
      typeof handleConnectRequest
    >[0];
    await handleConnectRequest(client, { action: "event", event: incoming });
    await handleConnectRequest(client, {
      action: "event",
      event: { ...incoming, text: "texto reentregue" },
    });
    expect(upsert.mock.calls.map((call) => call[0].event_key)).toEqual([
      "message:ZZTEST-incoming",
      "message:ZZTEST-incoming",
    ]);
    expect(upsert).toHaveBeenCalledWith(expect.anything(), {
      onConflict: "event_key",
      ignoreDuplicates: true,
    });
    expect(rpc).not.toHaveBeenCalled();
  });
  it("falha de armazenamento não é confirmada como recebimento", async () => {
    const client = {
      from: () => ({ upsert: vi.fn().mockResolvedValue({ error: { message: "offline" } }) }),
    } as unknown as Parameters<typeof handleConnectRequest>[0];
    await expect(
      handleConnectRequest(client, { action: "event", event: incoming }),
    ).rejects.toThrow("persistir");
  });
  it("modo de teste não consulta a fila nem envia ao serviço", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(
      sendWhatsApp(
        incoming.phone,
        { type: "text", text: "oi" },
        { test: true, provider: "connect" },
      ),
    ).resolves.toEqual({ ok: true, id: null, test: true });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("não trata template da Meta como texto no Connect", async () => {
    vi.stubEnv("CONNECT_WHATSAPP_BRIDGE_TOKEN", fixtureToken);
    await expect(
      sendWhatsApp(
        incoming.phone,
        { type: "template", name: "example", params: [] },
        { test: false, provider: "connect" },
      ),
    ).resolves.toMatchObject({ ok: false, error: "connect_nao_suporta_templates_meta" });
  });
  it("reserva um envio exclusivamente pelo RPC atômico, sem expor corpo interno", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValue({
        data: [
          {
            id: "job",
            claim_token: "claim",
            phone: incoming.phone,
            body: "olá",
            error: "internal",
          },
        ],
        error: null,
      });
    const result = await handleConnectRequest(
      { rpc } as unknown as Parameters<typeof handleConnectRequest>[0],
      { action: "pull" },
    );
    expect(rpc).toHaveBeenCalledExactlyOnceWith("claim_connect_whatsapp_send");
    expect(result).toEqual({
      ok: true,
      job: { id: "job", claim: "claim", phone: incoming.phone, text: "olá" },
    });
  });
  it("reconcilia mensagens pela operação atômica sem leitura e gravação separadas", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
    const client = { rpc } as unknown as Parameters<typeof reconcileConnectMessage>[0];
    await reconcileConnectMessage(client, "connect:00000000-0000-4000-8000-00000000c001");
    expect(rpc).toHaveBeenCalledExactlyOnceWith("reconcile_connect_whatsapp_message", {
      _id: "00000000-0000-4000-8000-00000000c001",
    });
  });
  it("guarda o estado do vínculo sem expor o pedido na resposta", async () => {
    const connection = {
      status: "waiting_qr" as const,
      linked: false,
      qr: "fixture-qr",
      pairingCode: null,
      linkExpiresAt: 1_800_000_180_000,
      retryAt: null,
      user: null,
      reason: null,
    };
    const eq = vi.fn().mockResolvedValue({ error: null });
    const update = vi.fn().mockReturnValue({ eq });
    const client = { from: vi.fn(() => ({ update })) } as unknown as Parameters<
      typeof handleConnectRequest
    >[0];
    await expect(
      handleConnectRequest(client, { action: "connection", connection }),
    ).resolves.toEqual({ ok: true });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ connection_status: "waiting_qr", connection_snapshot: connection }),
    );
  });
  it("entrega um pedido de QR ou código e rejeita telefone inválido", async () => {
    const command = { id: "00000000-0000-4000-8000-00000000c010", method: "qr" as const };
    const rpc = vi.fn().mockResolvedValue({ data: command, error: null });
    const client = { rpc } as unknown as Parameters<typeof handleConnectRequest>[0];
    await expect(handleConnectRequest(client, { action: "link" })).resolves.toEqual({
      ok: true,
      request: command,
    });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("claim_connect_whatsapp_link");
    expect(connectLinkCommand.safeParse({ ...command, method: "code", phone: "123" }).success).toBe(
      false,
    );
  });
  it("rejeita confirmação de envio com reserva inválida", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: false, error: null });
    await expect(
      handleConnectRequest({ rpc } as unknown as Parameters<typeof handleConnectRequest>[0], {
        action: "result",
        id: "job",
        claim: "wrong",
        status: "sent",
        timestamp: incoming.timestamp,
      }),
    ).rejects.toThrow("invalid_claim");
  });
});
