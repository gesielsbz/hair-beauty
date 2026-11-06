import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { staffClient } from "../supabase";

export default defineTool({
  name: "list_catalog", title: "Consultar profissionais e serviços",
  description: "Lista profissionais e serviços ativos acessíveis à equipe conectada, respeitando as permissões do app.",
  inputSchema: {}, annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_args, ctx) => {
    const sb = await staffClient(ctx);
    const [pros, services] = await Promise.all([
      sb.from("professionals").select("id,full_name,professional_services(service_id)").eq("active", true).order("full_name").limit(100),
      sb.from("services").select("id,name,duration_minutes,price_cents").eq("active", true).order("name").limit(100),
    ]);
    if (pros.error || services.error) throw new ToolError("Não foi possível consultar os serviços.");
    const result = {
      professionals: pros.data.map(p => ({ id: p.id, name: p.full_name, service_ids: p.professional_services.map(s => s.service_id) })),
      services: services.data.map(s => ({ id: s.id, name: s.name, duration_minutes: s.duration_minutes, price_cents: s.price_cents })),
    };
    return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
  },
});