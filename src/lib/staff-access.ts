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
  const email = input.email.trim().toLowerCase();
  const ticket = await client.rpc("begin_staff_provisioning", { _email: email });
  if (ticket.error || !ticket.data) throw new Error("Não foi possível autorizar o cadastro. Tente novamente.");
  let created: Awaited<ReturnType<typeof admin.createUser>>;
  try {
    created = await admin.createUser({
      email, password: input.password, email_confirm: true,
      user_metadata: { full_name: input.full_name, staff_provisioning_token: ticket.data },
    });
  } finally {
    // The Auth trigger consumes the ticket on success; otherwise release it for retry.
    await client.rpc("cancel_staff_provisioning", { _token: ticket.data });
  }
  if (created.error || !created.data.user) {
    const raw = created.error?.message?.trim() ?? "";
    throw new Error(raw.toLowerCase().includes("already") ? "E-mail já cadastrado." : raw || "Não foi possível criar o usuário.");
  }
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