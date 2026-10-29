import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizePhone } from "@/lib/phone";

async function assertAdmin(ctx: { supabase: { rpc: (...a: never[]) => unknown }; userId: string }) {
  const { data } = await (ctx.supabase as never as { rpc: (n: string, a: object) => Promise<{ data: boolean }> }).rpc("has_role", { _user_id: ctx.userId, _role: "admin" });
  if (!data) throw new Error("Acesso restrito ao administrador.");
}

export const createStaffUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    email: z.string().email().max(200), password: z.string().min(8).max(72), full_name: z.string().min(2).max(120),
    role: z.enum(["admin", "professional"]), professional_id: z.string().uuid().nullable(),
  }).parse(i))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as never);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const created = await supabaseAdmin.auth.admin.createUser({ email: data.email, password: data.password, email_confirm: true, user_metadata: { full_name: data.full_name } });
    if (created.error || !created.data.user) throw new Error(created.error?.message.includes("already") ? "E-mail já cadastrado." : "Não foi possível criar o usuário.");
    const uid = created.data.user.id;
    await supabaseAdmin.from("profiles").update({ full_name: data.full_name, professional_id: data.professional_id }).eq("id", uid);
    await supabaseAdmin.from("user_roles").upsert({ user_id: uid, role: data.role }, { onConflict: "user_id,role" });
    if (data.professional_id) await supabaseAdmin.from("professionals").update({ profile_id: uid }).eq("id", data.professional_id);
    await supabaseAdmin.from("audit_logs").insert({ actor_user_id: context.userId, action: "user.create", entity_type: "profile", entity_id: uid, metadata: { role: data.role } });
    return { ok: true };
  });

export const updateStaffUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid(), active: z.boolean(), role: z.enum(["admin", "professional"]), professional_id: z.string().uuid().nullable() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as never);
    if (data.id === context.userId && (!data.active || data.role !== "admin")) throw new Error("Você não pode remover seu próprio acesso de administrador.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("profiles").update({ active: data.active, professional_id: data.professional_id }).eq("id", data.id);
    await supabaseAdmin.from("user_roles").delete().eq("user_id", data.id);
    await supabaseAdmin.from("user_roles").insert({ user_id: data.id, role: data.role });
    await supabaseAdmin.from("audit_logs").insert({ actor_user_id: context.userId, action: "user.update", entity_type: "profile", entity_id: data.id, metadata: { role: data.role, active: data.active } });
    return { ok: true };
  });

export const listStaff = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as never);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: profiles }, { data: roles }, users] = await Promise.all([
      supabaseAdmin.from("profiles").select("*"), supabaseAdmin.from("user_roles").select("*"), supabaseAdmin.auth.admin.listUsers({ perPage: 200 }),
    ]);
    return (profiles ?? []).map((p) => ({
      ...p, email: users.data.users.find((u) => u.id === p.id)?.email ?? "", role: roles?.find((r) => r.user_id === p.id)?.role ?? null,
    }));
  });

/** Test-mode WhatsApp simulator: runs the real conversation flow without contacting Meta. */
export const simulateWhatsApp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ phone: z.string().min(8).max(20), text: z.string().min(1).max(500) }).parse(i))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as never);
    const phone = normalizePhone(data.phone);
    if (!phone) throw new Error("Telefone inválido.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { handleInbound } = await import("@/lib/whatsapp/bot.server");
    const r = await handleInbound(supabaseAdmin, { phone, text: data.text, providerMessageId: null, test: true });
    return { replies: r.replies };
  });

export const whatsappStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as never);
    return { connected: !!process.env["WHATSAPP_API_KEY"] && !!process.env["LOVABLE_API_KEY"] };
  });

export const runRemindersNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as never);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { processReminders } = await import("@/lib/whatsapp/reminders.server");
    return processReminders(supabaseAdmin);
  });
