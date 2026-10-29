import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return null;
      const [{ data: roles }, { data: profile }] = await Promise.all([
        supabase.from("user_roles").select("role").eq("user_id", u.user.id),
        supabase.from("profiles").select("*").eq("id", u.user.id).maybeSingle(),
      ]);
      const r = (roles ?? []).map((x) => x.role);
      return {
        id: u.user.id,
        email: u.user.email ?? "",
        name: profile?.full_name ?? "",
        professionalId: profile?.professional_id ?? null,
        isAdmin: r.includes("admin"),
        isProfessional: r.includes("professional"),
        hasAccess: r.length > 0 && (profile?.active ?? false),
      };
    },
    staleTime: 60_000,
  });
}
