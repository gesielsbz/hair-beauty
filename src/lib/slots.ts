import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { availableSlots, checkSlot, type AvailabilityInput } from "./availability";
import { addDaysIso, zonedToUtc } from "./tz";

type Client = SupabaseClient<Database>;

export async function loadAvailabilityInput(
  sb: Client,
  args: { professionalId: string; serviceId: string; date: string; ignoreAppointmentId?: string },
): Promise<AvailabilityInput | null> {
  const dayStart = zonedToUtc(args.date, "00:00").toISOString();
  const dayEnd = zonedToUtc(addDaysIso(args.date, 1), "00:00").toISOString();
  const [settings, service, pro, link, wh, blocks, appts] = await Promise.all([
    sb.from("business_settings").select("*").limit(1).maybeSingle(),
    sb.from("services").select("*").eq("id", args.serviceId).maybeSingle(),
    sb.from("professionals").select("id,active").eq("id", args.professionalId).maybeSingle(),
    sb.from("professional_services").select("service_id").eq("professional_id", args.professionalId).eq("service_id", args.serviceId),
    sb.from("working_hours").select("*").eq("professional_id", args.professionalId),
    sb.from("availability_blocks").select("start_at,end_at").eq("professional_id", args.professionalId).lt("start_at", dayEnd).gt("end_at", dayStart),
    sb.from("appointments").select("id,start_at,end_at,status,services(buffer_before_minutes,buffer_after_minutes)")
      .eq("professional_id", args.professionalId).in("status", ["pending", "confirmed"])
      .lt("start_at", dayEnd).gt("end_at", dayStart),
  ]);
  if (!settings.data || !service.data || !pro.data) return null;
  const rules = settings.data.booking_rules as Record<string, number>;
  return {
    date: args.date,
    now: new Date(),
    tz: settings.data.timezone,
    service: service.data,
    professional: pro.data,
    enabled: (link.data ?? []).length > 0,
    openingRules: settings.data.opening_rules as AvailabilityInput["openingRules"],
    holidays: settings.data.holidays ?? [],
    workingHours: wh.data ?? [],
    blocks: blocks.data ?? [],
    appointments: (appts.data ?? []).map((a) => {
      const s = a.services as unknown as { buffer_before_minutes: number; buffer_after_minutes: number } | null;
      return { id: a.id, start_at: a.start_at, end_at: a.end_at, status: a.status, buffer_before: s?.buffer_before_minutes ?? 0, buffer_after: s?.buffer_after_minutes ?? 0 };
    }),
    rules: { min_advance_minutes: rules.min_advance_minutes ?? 0, max_days_ahead: rules.max_days_ahead ?? 60, slot_step_minutes: rules.slot_step_minutes ?? 15 },
    ignoreAppointmentId: args.ignoreAppointmentId,
  };
}

export async function getSlots(sb: Client, args: Parameters<typeof loadAvailabilityInput>[1]) {
  const input = await loadAvailabilityInput(sb, args);
  return input ? availableSlots(input) : [];
}

/** Next free slots over the coming days, used as alternatives when a slot is taken. */
export async function suggestAlternatives(sb: Client, args: Parameters<typeof loadAvailabilityInput>[1], max = 6) {
  const out: { date: string; time: string }[] = [];
  for (let d = 0; d < 7 && out.length < max; d++) {
    const date = addDaysIso(args.date, d);
    const slots = await getSlots(sb, { ...args, date });
    for (const t of slots) { if (out.length < max) out.push({ date, time: t }); }
  }
  return out;
}

export { checkSlot };
