import { describe, expect, it, vi } from "vitest";
import { processReminders } from "@/lib/whatsapp/reminders.server";
const mocks = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("@/lib/whatsapp/send.server", () => ({ sendWhatsApp: mocks.send, withinServiceWindow: () => false }));
function fixture(queued = false) {
  const writes: { table: string; values: Record<string, unknown> }[] = [];
  const job = { id: "ZZTEST-job", attempts: 0, notification_type: "reminder_24h", appointments: { id: "appt", status: "confirmed", start_at: "2035-01-01T12:00:00Z", customers: { phone_e164: "+5511999990000", full_name: "ZZTEST" }, services: { name: "Corte" }, professionals: { full_name: "ZZTEST" } } };
  const from = vi.fn((table: string) => {
    let updated = false;
    const builder: Record<string, unknown> = {};
    for (const method of ["select","eq","lte","lt","order","limit","in"]) builder[method] = () => builder;
    builder["update"] = (values: Record<string, unknown>) => { writes.push({ table, values }); updated = true; return builder; };
    builder["single"] = async () => ({ data: table === "business_settings" ? { notification_settings: { test_mode: false } } : { enabled: true }, error: null });
    builder["maybeSingle"] = async () => ({ data: table === "connect_whatsapp_outbox" && queued ? { id: "queued" } : null, error: null });
    builder["then"] = (resolve: (value: unknown) => unknown) => resolve({ data: table === "notification_jobs" ? updated ? [{ id: job.id }] : [job] : null, error: null });
    return builder;
  });
  const rpc = vi.fn().mockResolvedValue({ data: queued ? [] : [job.id], error: null });
  return { client: { from, rpc } as unknown as Parameters<typeof processReminders>[0], writes, rpc };
}
describe("lembretes pela ponte dedicada", () => {
  it("seleciona apenas lembretes ainda sem envio, sem bloquear a fila com os já enfileirados", async () => {
    const f = fixture(true); mocks.send.mockReset();
    expect(await processReminders(f.client)).toEqual({ sent: 0, queued: 0, skipped: 0, failed: 0 });
    expect(f.rpc).toHaveBeenCalledExactlyOnceWith("connect_pending_reminder_ids");
    expect(mocks.send).not.toHaveBeenCalled();
  });
  it("envia texto comum fora da janela Meta e não marca fila como envio confirmado", async () => {
    const f = fixture(); mocks.send.mockResolvedValue({ ok: true, id: null, test: false, queued: true });
    expect(await processReminders(f.client)).toEqual({ sent: 0, queued: 1, skipped: 0, failed: 0 });
    expect(mocks.send).toHaveBeenCalledWith("+5511999990000", expect.objectContaining({ type: "text" }), expect.objectContaining({ provider: "connect", notificationJobId: "ZZTEST-job" }));
    expect(f.writes).toContainEqual({ table: "notification_jobs", values: expect.objectContaining({ status: "pending", sent_at: null }) });
  });
});
