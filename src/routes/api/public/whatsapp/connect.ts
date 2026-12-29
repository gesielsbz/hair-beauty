import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/whatsapp/connect")({
  server: { handlers: { POST: async ({ request }) => {
    const { authenticateConnect, readConnectRequest, handleConnectRequest } = await import("@/lib/whatsapp/connect.server");
    const denied = authenticateConnect(request, process.env["CONNECT_WHATSAPP_BRIDGE_TOKEN"]);
    if (denied) return denied;
    let data;
    try { data = await readConnectRequest(request); }
    catch { return new Response("Solicitação inválida", { status: 400 }); }
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      return Response.json(await handleConnectRequest(supabaseAdmin, data), { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      if (error instanceof Error && error.message === "invalid_claim") return new Response("Reserva de envio inválida", { status: 409 });
      return new Response("Falha temporária na ponte", { status: 503 });
    }
  } } },
});
