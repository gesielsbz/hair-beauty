import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { staffClient } from "../supabase";
import { formatInTimeZone } from "date-fns-tz";

export default defineTool({
  name: "check_availability", title: "Consultar disponibilidade",
  description: "Verifica no banco um horário de agendamento online para profissional acessível à equipe conectada; não reserva nem garante o horário.",
  inputSchema: {
    professional_id: z.string().uuid().describe("ID do profissional no catálogo."),
    service_id: z.string().uuid().describe("ID do serviço no catálogo."),
    start: z.string().datetime({ offset: true }).describe("Horário desejado em ISO 8601 com fuso."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ professional_id, service_id, start }, ctx) => {
    const sb = await staffClient(ctx);
    const scope = await sb.rpc("slot_allowed_for_caller", { _professional: professional_id });
    if (scope.error || scope.data !== true) throw new ToolError("Profissional fora do seu acesso.");
    const [pro, settings] = await Promise.all([
      sb.from("professionals").select("slug,online_booking").eq("id", professional_id).maybeSingle(),
      sb.from("business_settings").select("timezone").limit(1).single(),
    ]);
    if (pro.error || settings.error || !pro.data?.slug || !pro.data.online_booking) throw new ToolError("Consulta disponível somente para profissionais com agendamento online ativo.");
    const date = formatInTimeZone(new Date(start), settings.data.timezone, "yyyy-MM-dd");
    const time = formatInTimeZone(new Date(start), settings.data.timezone, "HH:mm");
    const { data, error } = await sb.rpc("public_available_slots", { _slug: pro.data.slug, _service: service_id, _date: date });
    if (error || !Array.isArray(data)) throw new ToolError("Não foi possível verificar a disponibilidade.");
    const result = { available: data.includes(time) && formatInTimeZone(new Date(start), settings.data.timezone, "ss.SSS") === "00.000", date, time, timezone: settings.data.timezone, available_times: data.filter((t): t is string => typeof t === "string") };
    return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
  },
});