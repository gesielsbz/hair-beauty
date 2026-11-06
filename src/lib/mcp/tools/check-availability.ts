import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { staffClient } from "../supabase";

export default defineTool({
  name: "check_availability", title: "Consultar disponibilidade",
  description: "Verifica no banco se um horário está disponível para profissional e serviço acessíveis; não reserva nem garante o horário.",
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
    const { data, error } = await sb.rpc("check_slot", { _professional: professional_id, _service: service_id, _start: start });
    if (error) throw new ToolError("Não foi possível verificar a disponibilidade.");
    return { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: { availability: data } };
  },
});