import { createFileRoute } from "@tanstack/react-router";

// Serves avatar/cover files of active, online-booking professionals from the
// private professional-media bucket through a stable public URL.
export const Route = createFileRoute("/api/public/media/$id")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data, error } = await supabaseAdmin.rpc("public_media_file", { _id: params.id });
        const path = data?.[0]?.storage_path;
        if (error || !path) return new Response("Not found", { status: 404 });
        const file = await supabaseAdmin.storage.from("professional-media").download(path);
        if (file.error || !file.data) return new Response("Not found", { status: 404 });
        const type = path.endsWith(".png") ? "image/png" : path.endsWith(".webp") ? "image/webp" : "image/jpeg";
        return new Response(file.data, {
          headers: {
            "Content-Type": type,
            "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
          },
        });
      },
    },
  },
});
