import { createFileRoute } from "@tanstack/react-router";
import { verifyWebhookRequest } from "@lovable.dev/webhooks-js";

export const Route = createFileRoute("/api/public/whatsapp/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["WHATSAPP_API_KEY"];
        if (!secret) return new Response("Not configured", { status: 503 });
        let payload: unknown;
        try {
          ({ payload } = await verifyWebhookRequest({ req: request, secret, maxBodyBytes: 4 * 1024 * 1024 }));
        } catch {
          return new Response("Invalid signature", { status: 401 });
        }
        const deliveryId = request.headers.get("x-lovable-delivery");
        const event = request.headers.get("x-lovable-event");
        if (!deliveryId || !event || deliveryId.length > 200 || event.length > 100) return new Response("Bad request", { status: 400 });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { runEvent, recoverPending } = await import("@/lib/whatsapp/process.server");

        const ins = await supabaseAdmin.from("whatsapp_webhook_events")
          .upsert({ delivery_id: deliveryId, event, payload: payload as never }, { onConflict: "delivery_id", ignoreDuplicates: true });
        if (ins.error) return new Response("Storage error", { status: 500 });
        const { data: row } = await supabaseAdmin.from("whatsapp_webhook_events").select("*").eq("delivery_id", deliveryId).single();
        if (!row) return new Response("Storage error", { status: 500 });

        if (!row.processed_at) {
          const ok = await runEvent(supabaseAdmin, row);
          if (!ok) return new Response("Processing failed", { status: 500 });
        }
        await recoverPending(supabaseAdmin, 3).catch(() => {});
        return new Response("ok");
      },
    },
  },
});
