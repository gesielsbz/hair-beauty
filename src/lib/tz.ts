import { fromZonedTime, formatInTimeZone, toZonedTime } from "date-fns-tz";

export const TZ = "America/Sao_Paulo";

/** "2026-10-29" + "14:30" in São Paulo → UTC Date */
export function zonedToUtc(date: string, time: string, tz = TZ): Date {
  return fromZonedTime(`${date}T${time.length === 5 ? time + ":00" : time}`, tz);
}

export function fmtDate(d: Date | string, tz = TZ) {
  return formatInTimeZone(new Date(d), tz, "dd/MM/yyyy");
}
export function fmtTime(d: Date | string, tz = TZ) {
  return formatInTimeZone(new Date(d), tz, "HH:mm");
}
export function fmtDateTime(d: Date | string, tz = TZ) {
  return formatInTimeZone(new Date(d), tz, "dd/MM/yyyy HH:mm");
}
/** yyyy-MM-dd in the business timezone */
export function isoDay(d: Date | string, tz = TZ) {
  return formatInTimeZone(new Date(d), tz, "yyyy-MM-dd");
}
export function weekdayOf(dateIso: string) {
  return new Date(`${dateIso}T12:00:00Z`).getUTCDay();
}
export function addDaysIso(dateIso: string, n: number) {
  const d = new Date(`${dateIso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function todayIso(tz = TZ) {
  return isoDay(new Date(), tz);
}
export function zoned(d: Date | string, tz = TZ) {
  return toZonedTime(new Date(d), tz);
}

/** Parses "DD/MM/AAAA", "DD/MM" or "hoje"/"amanhã" relative to today (São Paulo). */
export function parseBrDate(input: string, now = new Date()): string | null {
  const t = input.trim().toLowerCase();
  const today = isoDay(now);
  if (t === "hoje") return today;
  if (t === "amanha" || t === "amanhã") return addDaysIso(today, 1);
  const m = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if (!m) return null;
  const day = +m[1], month = +m[2];
  let year = m[3] ? +m[3] : +today.slice(0, 4);
  if (year < 100) year += 2000;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const check = new Date(`${iso}T12:00:00Z`);
  if (check.getUTCDate() !== day) return null;
  if (!m[3] && iso < today) return `${year + 1}${iso.slice(4)}`;
  return iso;
}

export const brl = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
