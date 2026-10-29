import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/jobs/send-reminders")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { processReminders } = await import("@/lib/whatsapp/reminders.server");
        const { recoverPending } = await import("@/lib/whatsapp/process.server");
        const result = await processReminders(supabaseAdmin);
        await recoverPending(supabaseAdmin, 10).catch(() => {});
        return Response.json(result);
      },
    },
  },
});
