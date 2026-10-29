import { zonedToUtc, weekdayOf, TZ } from "./tz";

export type DayRule = { open: string; close: string } | null;
export interface AvailabilityInput {
  date: string; // yyyy-MM-dd (business tz)
  now: Date;
  tz?: string;
  service: { duration_minutes: number; buffer_before_minutes: number; buffer_after_minutes: number; active: boolean };
  professional: { active: boolean };
  enabled: boolean; // professional can perform service
  openingRules: Record<string, DayRule>;
  holidays: string[];
  workingHours: { weekday: number; start_time: string; end_time: string; break_start: string | null; break_end: string | null; active: boolean }[];
  blocks: { start_at: string; end_at: string }[];
  appointments: { start_at: string; end_at: string; status: string; buffer_before: number; buffer_after: number; id?: string }[];
  rules: { min_advance_minutes: number; max_days_ahead: number; slot_step_minutes: number };
  ignoreAppointmentId?: string;
}

export type Reason =
  | "servico_inativo" | "profissional_inativo" | "profissional_nao_habilitado" | "feriado"
  | "estabelecimento_fechado" | "folga" | "fora_do_expediente" | "intervalo" | "bloqueio"
  | "conflito" | "antecedencia_minima" | "limite_dias_futuros";

export const REASON_LABEL: Record<string, string> = {
  servico_inativo: "Serviço inativo.",
  profissional_inativo: "Profissional inativo.",
  profissional_nao_habilitado: "Profissional não habilitado para este serviço.",
  feriado: "Dia sem atendimento (feriado).",
  estabelecimento_fechado: "Estabelecimento fechado neste horário.",
  folga: "Profissional de folga neste dia.",
  fora_do_expediente: "Fora do expediente do profissional.",
  intervalo: "Horário coincide com o intervalo do profissional.",
  bloqueio: "Horário bloqueado (folga, férias ou pausa).",
  conflito: "Já existe um agendamento neste horário.",
  antecedencia_minima: "Antecedência mínima não respeitada.",
  limite_dias_futuros: "Data além do limite de dias futuros.",
  sem_permissao: "Você não tem permissão para esta ação.",
  status_invalido: "Status não permite esta operação.",
  status_final: "Agendamento já finalizado.",
  nao_encontrado: "Agendamento não encontrado.",
};

const ACTIVE = new Set(["pending", "confirmed"]);
const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const pad = (n: number) => String(n).padStart(2, "0");
const minToTime = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const overlaps = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 && a1 > b0;

/** Mirrors public.check_slot in the database. Returns null when the slot is free. */
export function checkSlot(i: AvailabilityInput, time: string): Reason | null {
  const tz = i.tz ?? TZ;
  const s = i.service;
  if (!s.active) return "servico_inativo";
  if (!i.professional.active) return "profissional_inativo";
  if (!i.enabled) return "profissional_nao_habilitado";
  const start = zonedToUtc(i.date, time, tz).getTime();
  const end = start + s.duration_minutes * 60000;
  if (start < i.now.getTime() + i.rules.min_advance_minutes * 60000) return "antecedencia_minima";
  if (start > i.now.getTime() + i.rules.max_days_ahead * 86400000) return "limite_dias_futuros";
  const sm = toMin(time), em = sm + s.duration_minutes;
  if (em > 24 * 60) return "fora_do_expediente";
  if (i.holidays.includes(i.date)) return "feriado";
  const wd = weekdayOf(i.date);
  const oh = i.openingRules[String(wd)];
  if (!oh) return "estabelecimento_fechado";
  if (sm < toMin(oh.open) || em > toMin(oh.close)) return "estabelecimento_fechado";
  const wh = i.workingHours.find((w) => w.weekday === wd && w.active);
  if (!wh) return "folga";
  if (sm < toMin(wh.start_time) || em > toMin(wh.end_time)) return "fora_do_expediente";
  if (wh.break_start && wh.break_end && overlaps(sm, em, toMin(wh.break_start), toMin(wh.break_end))) return "intervalo";
  for (const b of i.blocks) if (overlaps(start, end, +new Date(b.start_at), +new Date(b.end_at))) return "bloqueio";
  const o0 = start - s.buffer_before_minutes * 60000, o1 = end + s.buffer_after_minutes * 60000;
  for (const a of i.appointments) {
    if (!ACTIVE.has(a.status) || (i.ignoreAppointmentId && a.id === i.ignoreAppointmentId)) continue;
    const a0 = +new Date(a.start_at) - a.buffer_before * 60000;
    const a1 = +new Date(a.end_at) + a.buffer_after * 60000;
    if (overlaps(o0, o1, a0, a1)) return "conflito";
  }
  return null;
}

/** All free start times ("HH:mm") on the given day. */
export function availableSlots(i: AvailabilityInput): string[] {
  const wd = weekdayOf(i.date);
  const wh = i.workingHours.find((w) => w.weekday === wd && w.active);
  if (!wh) return [];
  const step = Math.max(5, i.rules.slot_step_minutes || 15);
  const out: string[] = [];
  for (let m = toMin(wh.start_time); m + i.service.duration_minutes <= toMin(wh.end_time); m += step) {
    const t = minToTime(m);
    if (checkSlot(i, t) === null) out.push(t);
  }
  return out;
}
