import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { staffClient } from "../supabase";

export default defineTool({
  name: "list_agenda", title: "Consultar agenda",
  description: "Consulta até 100 agendamentos em um intervalo de até 31 dias, somente dentro do acesso da equipe conectada; não retorna contatos ou notas.",
  inputSchema: {
    from: z.string().datetime({ offset: true }).describe("Início inclusivo em ISO 8601 com fuso."),
    to: z.string().datetime({ offset: true }).describe("Fim exclusivo em ISO 8601 com fuso, até 31 dias depois."),
    professional_id: z.string().uuid().optional().describe("Filtrar por um profissional acessível."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ from, to, professional_id }, ctx) => {
    const span = Date.parse(to) - Date.parse(from);
    if (span <= 0 || span > 31 * 86400000) throw new ToolError("Informe um intervalo de até 31 dias, com fim posterior ao início.");
    const sb = await staffClient(ctx);
    let query = sb.from("appointments").select("id,start_at,end_at,status,professional_id,service_id,services(name),professionals(full_name)").gte("start_at", from).lt("start_at", to).order("start_at").limit(101);
    if (professional_id) query = query.eq("professional_id", professional_id);
    const { data, error } = await query;
    if (error) throw new ToolError("Não foi possível consultar a agenda.");
    const rows = data.slice(0, 100).map(a => ({ id: a.id, start_at: a.start_at, end_at: a.end_at, status: a.status, professional_id: a.professional_id, service_id: a.service_id, service: a.services?.name ?? null, professional: a.professionals?.full_name ?? null }));
    const result = { appointments: rows, truncated: data.length > 100 };
    return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
  },
});