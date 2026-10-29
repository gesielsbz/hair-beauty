import { describe, it, expect } from "vitest";
import { checkSlot, availableSlots, type AvailabilityInput } from "@/lib/availability";
import { normalizePhone } from "@/lib/phone";
import { zonedToUtc, parseBrDate, fmtTime } from "@/lib/tz";
import { parseChoice } from "@/lib/whatsapp/menu";
import { nextStatus } from "@/lib/whatsapp/status";
import { withinServiceWindow } from "@/lib/whatsapp/send.server";

// 2030-01-07 is a Monday
const DATE = "2030-01-07";
const base = (o: Partial<AvailabilityInput> = {}): AvailabilityInput => ({
  date: DATE, now: new Date("2030-01-01T12:00:00Z"),
  service: { duration_minutes: 30, buffer_before_minutes: 0, buffer_after_minutes: 0, active: true },
  professional: { active: true }, enabled: true,
  openingRules: { "1": { open: "09:00", close: "19:00" } }, holidays: [],
  workingHours: [{ weekday: 1, start_time: "09:00", end_time: "18:00", break_start: "12:00", break_end: "13:00", active: true }],
  blocks: [], appointments: [], rules: { min_advance_minutes: 60, max_days_ahead: 3650, slot_step_minutes: 15 }, ...o,
});
const appt = (s: string, e: string, status = "confirmed", bb = 0, ba = 0) => ({ start_at: zonedToUtc(DATE, s).toISOString(), end_at: zonedToUtc(DATE, e).toISOString(), status, buffer_before: bb, buffer_after: ba });

describe("regras de disponibilidade", () => {
  it("aceita horário dentro do expediente", () => expect(checkSlot(base(), "10:00")).toBeNull());
  it("recusa fora do expediente", () => expect(checkSlot(base(), "18:00")).toBe("fora_do_expediente"));
  it("recusa serviço maior que o intervalo disponível", () => expect(checkSlot(base({ service: { ...base().service, duration_minutes: 120 } }), "17:00")).toBe("fora_do_expediente"));
  it("recusa durante o intervalo de almoço", () => expect(checkSlot(base(), "11:45")).toBe("intervalo"));
  it("recusa profissional não habilitado", () => expect(checkSlot(base({ enabled: false }), "10:00")).toBe("profissional_nao_habilitado"));
  it("recusa dia de folga", () => expect(checkSlot(base({ date: "2030-01-08", openingRules: { "2": { open: "09:00", close: "19:00" } } }), "10:00")).toBe("folga"));
  it("recusa durante bloqueio", () => expect(checkSlot(base({ blocks: [{ start_at: zonedToUtc(DATE, "09:30").toISOString(), end_at: zonedToUtc(DATE, "11:00").toISOString() }] }), "10:00")).toBe("bloqueio"));
  it("recusa sobreposição parcial 10:00–10:30 x 10:15–10:45", () => expect(checkSlot(base({ appointments: [appt("10:00", "10:30")] }), "10:15")).toBe("conflito"));
  it("aceita horário encostado (10:30 após 10:00–10:30)", () => expect(checkSlot(base({ appointments: [appt("10:00", "10:30")] }), "10:30")).toBeNull());
  it("considera buffer depois do serviço existente", () => expect(checkSlot(base({ appointments: [appt("10:00", "10:30", "confirmed", 0, 15)] }), "10:30")).toBe("conflito"));
  it("considera buffer antes do novo serviço", () => expect(checkSlot(base({ service: { ...base().service, buffer_before_minutes: 15 }, appointments: [appt("10:00", "10:30")] }), "10:30")).toBe("conflito"));
  it("cancelamento libera o horário", () => expect(checkSlot(base({ appointments: [appt("10:00", "10:30", "cancelled")] }), "10:00")).toBeNull());
  it("respeita antecedência mínima", () => expect(checkSlot(base({ now: zonedToUtc(DATE, "09:30") }), "10:00")).toBe("antecedencia_minima"));
  it("respeita limite de dias futuros", () => expect(checkSlot(base({ rules: { ...base().rules, max_days_ahead: 3 } }), "10:00")).toBe("limite_dias_futuros"));
  it("recusa feriado", () => expect(checkSlot(base({ holidays: [DATE] }), "10:00")).toBe("feriado"));
  it("gera horários sem o intervalo de almoço", () => {
    const s = availableSlots(base());
    expect(s).toContain("09:00"); expect(s).not.toContain("12:00"); expect(s).toContain("13:00"); expect(s.at(-1)).toBe("17:30");
  });
});

describe("fuso horário e telefone", () => {
  it("14:30 em São Paulo = 17:30 UTC", () => expect(zonedToUtc("2030-01-07", "14:30").toISOString()).toBe("2030-01-07T17:30:00.000Z"));
  it("exibe no fuso de São Paulo", () => expect(fmtTime("2030-01-07T17:30:00Z")).toBe("14:30"));
  it("interpreta DD/MM", () => expect(parseBrDate("15/11/2030")).toBe("2030-11-15"));
  it("recusa data inválida", () => expect(parseBrDate("31/02/2030")).toBeNull());
  it("normaliza celular brasileiro", () => expect(normalizePhone("(11) 91234-5678")).toBe("+5511912345678"));
  it("mesmo número em formatos diferentes vira igual", () => expect(normalizePhone("+55 11 91234-5678")).toBe(normalizePhone("011 91234 5678")));
  it("recusa telefone inválido", () => expect(normalizePhone("123")).toBeNull());
});

describe("WhatsApp", () => {
  it("entende opção do menu", () => { expect(parseChoice("1", 6)).toBe(1); expect(parseChoice("7", 6)).toBeNull(); expect(parseChoice("cancelar", 6)).toBe(4); });
  it("status fora de ordem não regride", () => { expect(nextStatus("delivered", "sent")).toBe("delivered"); expect(nextStatus("sent", "read")).toBe("read"); });
  it("fora da janela de 24h exige template", () => {
    const now = new Date("2030-01-02T12:00:00Z");
    expect(withinServiceWindow("2030-01-01T11:00:00Z", now)).toBe(false);
    expect(withinServiceWindow("2030-01-02T01:00:00Z", now)).toBe(true);
    expect(withinServiceWindow(null, now)).toBe(false);
  });
});
