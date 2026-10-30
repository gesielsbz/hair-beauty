import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return null;
      const [roleResult, profileResult, access] = await Promise.all([
        supabase.from("user_roles").select("role").eq("user_id", u.user.id),
        supabase.from("profiles").select("*").eq("id", u.user.id).maybeSingle(),
        supabase.rpc("is_staff", { _user_id: u.user.id }),
      ]);
      if (roleResult.error || profileResult.error || access.error) throw new Error("Não foi possível verificar o acesso.");
      const roles = roleResult.data;
      const profile = profileResult.data;
      const r = (roles ?? []).map((x) => x.role);
      return {
        id: u.user.id,
        email: u.user.email ?? "",
        name: profile?.full_name ?? "",
        professionalId: profile?.professional_id ?? null,
        isAdmin: access.data === true && r.includes("admin"),
        isProfessional: r.includes("professional"),
        hasAccess: access.data === true,
      };
    },
    staleTime: 0,
    refetchInterval: 15_000,
  });
}
