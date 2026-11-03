import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizePhone } from "@/lib/phone";
import { assertActiveAdmin, provisionStaffAccount } from "@/lib/staff-access";

const assertAdmin = assertActiveAdmin;

export const createStaffUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    email: z.string().email().max(200), password: z.string().min(8).max(72), full_name: z.string().min(2).max(120),
    role: z.enum(["admin", "professional"]), professional_id: z.string().uuid().nullable(),
  }).parse(i))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return provisionStaffAccount(supabaseAdmin.auth.admin, context.supabase, data);
  });

export const updateStaffUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid(), active: z.boolean(), role: z.enum(["admin", "professional"]), professional_id: z.string().uuid().nullable() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    if (data.id === context.userId && (!data.active || data.role !== "admin")) throw new Error("Você não pode remover seu próprio acesso de administrador.");
    const { data: saved, error } = await context.supabase.rpc("manage_staff_access", {
      _id: data.id, _active: data.active, _role: data.role, _professional: data.professional_id as string, // SQL accepts null (admin without professional link)
    });
    if (error || !saved) throw new Error(error?.message ?? "Não foi possível atualizar o acesso.");
    return { ok: true };
  });

export const listStaff = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [profileResult, roleResult, users] = await Promise.all([
      context.supabase.from("profiles").select("*"), context.supabase.from("user_roles").select("*"), supabaseAdmin.auth.admin.listUsers({ perPage: 200 }),
    ]);
    if (profileResult.error || roleResult.error || users.error) throw new Error("Não foi possível consultar a equipe.");
    const profiles = profileResult.data;
    const roles = roleResult.data;
    return (profiles ?? []).map((p) => ({
      ...p, email: users.data.users.find((u) => u.id === p.id)?.email ?? "", role: roles?.find((r) => r.user_id === p.id)?.role ?? null,
    }));
  });

/** Test-mode WhatsApp simulator: runs the real conversation flow without contacting Meta. */
export const simulateWhatsApp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ phone: z.string().min(8).max(20), text: z.string().min(1).max(500) }).parse(i))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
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
    await assertAdmin(context);
    return { connected: !!process.env["WHATSAPP_API_KEY"] && !!process.env["LOVABLE_API_KEY"] };
  });

export const runRemindersNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { processReminders } = await import("@/lib/whatsapp/reminders.server");
    return processReminders(supabaseAdmin);
  });
