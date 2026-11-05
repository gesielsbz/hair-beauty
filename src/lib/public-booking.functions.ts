import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { PortfolioItem } from "@/lib/portfolio";

export interface PublicService { id: string; name: string; description: string | null; duration_minutes: number; price_cents: number }
export interface PublicPage {
  professional: { slug: string; name: string; photo_url: string | null; cover_url: string | null; bio: string | null };
  business: { name: string; logo_url: string | null; address: string | null; timezone: string; max_days_ahead: number } | null;
  services: PublicService[];
  portfolio: PortfolioItem[];
}
export interface PublicPro { slug: string; name: string; photo_url: string | null; bio: string | null }

function publicClient() {
  const key = process.env.SUPABASE_PUBLISHABLE_KEY!;
  return createClient<Database>(process.env.SUPABASE_URL!, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (key.startsWith("sb_")) { h.delete("Authorization"); h.set("apikey", key); }
        return fetch(input, { ...init, headers: h });
      },
    },
  });
}

export const getPublicPage = createServerFn({ method: "GET" })
  .inputValidator((d: { slug: string }) => ({ slug: String(d.slug).slice(0, 80) }))
  .handler(async ({ data }) => {
    const { data: page, error } = await publicClient().rpc("public_professional_page", { _slug: data.slug });
    if (error) throw new Error("Não foi possível carregar a página.");
    return (page ?? null) as unknown as PublicPage | null;
  });

export const listPublicPros = createServerFn({ method: "GET" }).handler(async () => {
  const { data, error } = await publicClient().rpc("public_professional_list");
  if (error) throw new Error("Não foi possível carregar os profissionais.");
  return (data ?? []) as unknown as PublicPro[];
});

// Signs portfolio photos server-side, only for paths the public page RPC
// exposes (active, online-booking professionals). Storage has no public read.
export const getPortfolioPhotoUrls = createServerFn({ method: "GET" })
  .inputValidator((d: { slug: string }) => ({ slug: String(d.slug).slice(0, 80) }))
  .handler(async ({ data }) => {
    const { data: page, error } = await publicClient().rpc("public_professional_page", { _slug: data.slug });
    if (error || !page) return {} as Record<string, string>;
    const paths = ((page as unknown as PublicPage).portfolio ?? []).map((i) => i.storage_path);
    if (!paths.length) return {} as Record<string, string>;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const signed = await supabaseAdmin.storage.from("professional-portfolio").createSignedUrls(paths, 3600);
    if (signed.error) throw new Error("Não foi possível carregar as fotos.");
    return Object.fromEntries((signed.data ?? []).filter((i) => i.signedUrl).map((i) => [i.path, i.signedUrl])) as Record<string, string>;
  });
