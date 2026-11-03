import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

type Client = SupabaseClient<Database>;
type StaffInput = { email: string; password: string; full_name: string; role: "admin" | "professional"; professional_id: string | null };

export async function assertActiveAdmin(ctx: { supabase: Pick<Client, "rpc">; userId: string }) {
  const { data, error } = await ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "admin" });
  if (error || data !== true) throw new Error("Acesso restrito ao administrador.");
}

/** Auth provisioning spans two services; compensate only the account created here. */
export async function provisionStaffAccount(admin: Client["auth"]["admin"], client: Pick<Client, "rpc">, input: StaffInput) {
  const created = await admin.createUser({
    email: input.email, password: input.password, email_confirm: true,
    user_metadata: { full_name: input.full_name }, app_metadata: { staff_provisioned: true },
  });
  if (created.error || !created.data.user) throw new Error(created.error?.message.includes("already") ? "E-mail já cadastrado." : "Não foi possível criar o usuário.");
  const id = created.data.user.id;
  try {
    const { data, error } = await client.rpc("manage_staff_access", {
      _id: id, _active: true, _role: input.role, _professional: input.professional_id as string, // SQL accepts null
      _full_name: input.full_name, _creating: true,
    });
    if (error || data !== true) throw new Error(error?.message ?? "Não foi possível conceder acesso.");
    return { ok: true };
  } catch (error) {
    const cleanup = await admin.deleteUser(id);
    if (cleanup.error) throw new Error("O acesso não foi concedido, mas a conta pendente não pôde ser removida. Revise a equipe antes de tentar novamente.");
    throw error;
  }
}