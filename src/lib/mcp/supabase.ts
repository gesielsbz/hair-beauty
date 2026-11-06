import { createClient } from "@supabase/supabase-js";
import { ToolError, type ToolContext } from "@lovable.dev/mcp-js";
import type { Database } from "@/integrations/supabase/types";

export function supabaseForUser(ctx: ToolContext) {
  const token = ctx.getToken();
  if (!token) throw new ToolError("Entre na sua conta para consultar o app.");
  const url = process.env["SUPABASE_URL"] ?? import.meta.env.VITE_SUPABASE_URL;
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"] ?? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new ToolError("Conexão indisponível.");
  return createClient<Database>(url, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function staffClient(ctx: ToolContext) {
  const sb = supabaseForUser(ctx);
  const userId = ctx.getUserId();
  if (!userId) throw new ToolError("Acesso restrito à equipe ativa.");
  const { data, error } = await sb.rpc("is_staff", { _user_id: userId });
  if (error || data !== true) throw new ToolError("Acesso restrito à equipe ativa.");
  return sb;
}