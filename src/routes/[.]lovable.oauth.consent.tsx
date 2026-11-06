import { createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/.lovable/oauth/consent")({
  ssr: false,
  validateSearch: (s: Record<string, unknown>) => ({ authorization_id: typeof s["authorization_id"] === "string" ? s["authorization_id"] : "" }),
  head: () => ({ meta: [
    { title: "Conectar agente — Hair Beauty" }, { name: "description", content: "Autorize um agente a consultar o Hair Beauty com as permissões da sua conta." },
    { property: "og:title", content: "Conectar agente — Hair Beauty" }, { property: "og:description", content: "Conexão protegida de agentes à sua conta Hair Beauty." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  beforeLoad: async ({ search, location }) => {
    if (!search.authorization_id) throw new Error("Solicitação ausente. Inicie a conexão novamente no agente.");
    const { data, error } = await supabase.auth.getSession();
    if (error) throw new Error("Não foi possível verificar sua sessão.");
    if (!data.session) throw redirect({ to: "/auth", search: { next: location.pathname + location.searchStr + location.hash } });
  },
  loader: async ({ location }) => {
    const id = new URLSearchParams(location.searchStr).get("authorization_id");
    if (!id) throw new Error("Solicitação ausente.");
    const { data: session } = await supabase.auth.getSession();
    const user = session.session?.user;
    if (!user) throw new Error("Sua sessão expirou. Entre novamente.");
    const access = await supabase.rpc("is_staff", { _user_id: user.id });
    if (access.error || access.data !== true) throw new Error("Somente membros ativos da equipe podem conectar agentes.");
    const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(id);
    if (error) throw new Error("Solicitação inválida, expirada ou indisponível. Inicie a conexão novamente no agente.");
    if (data && "redirect_url" in data) throw redirect({ href: data.redirect_url });
    return { details: data, email: user.email ?? "" };
  },
  pendingComponent: () => <main className="grid min-h-screen place-items-center p-6"><p>Carregando solicitação…</p></main>,
  errorComponent: ({ error }) => <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-4 p-6"><h1 className="text-3xl">Conexão indisponível</h1><p role="alert">{error instanceof Error ? error.message : "Não foi possível carregar a solicitação."}</p><Button asChild variant="outline"><a href="/auth">Voltar ao acesso</a></Button></main>,
  component: Consent,
});

function Consent() {
  const { details, email } = Route.useLoaderData();
  const { authorization_id } = Route.useSearch();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const name = details?.client.name ?? "agente";
  const scopeLabels: Record<string, string> = { openid: "Identificação da sua conta", email: "Seu endereço de e-mail", profile: "Seu perfil básico" };
  async function decide(approve: boolean) {
    setBusy(true); setError("");
    try {
      const { data, error: failure } = approve
        ? await supabase.auth.oauth.approveAuthorization(authorization_id, { skipBrowserRedirect: true })
        : await supabase.auth.oauth.denyAuthorization(authorization_id, { skipBrowserRedirect: true });
      if (failure) throw failure;
      if (!data?.redirect_url) throw new Error("Resposta indisponível. Tente novamente.");
      window.location.assign(data.redirect_url);
    } catch { setError("Não foi possível concluir sua decisão. Tente novamente ou reinicie a conexão."); setBusy(false); }
  }
  return <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-5 p-6">
    <h1 className="text-3xl">Conectar {name} ao Hair Beauty</h1>
    <div className="border-b pb-4"><p className="font-medium">{email}</p><Button variant="link" className="h-auto p-0" disabled={busy} onClick={async () => { await supabase.auth.signOut(); window.location.reload(); }}>Trocar conta</Button></div>
    <p>Esta conexão permite que {name} consulte o app como você.</p>
    <p className="break-all text-sm text-muted-foreground">Destino: {details?.redirect_uri}</p>
    <ul className="list-inside list-disc space-y-1 text-sm">{(details?.scope ?? "").split(/\s+/).filter(Boolean).map(scope => <li key={scope}>{scopeLabels[scope] ?? `Permissão adicional solicitada: ${scope}`}</li>)}</ul>
    <p className="text-sm">Consultas de agenda, profissionais, serviços e disponibilidade. Sem criar ou cancelar agendamentos e sem enviar mensagens.</p>
    <p className="text-sm text-muted-foreground">As permissões da sua conta continuam valendo. Esta conexão não amplia seu acesso.</p>
    {error && <p role="alert" className="text-destructive">{error}</p>}
    <div className="flex flex-wrap gap-3"><Button disabled={busy} onClick={() => decide(true)}>Permitir conexão</Button><Button variant="outline" disabled={busy} onClick={() => decide(false)}>Cancelar conexão</Button></div>
  </main>;
}