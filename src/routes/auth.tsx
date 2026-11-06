import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import hero from "@/assets/salon-hero.jpg";
import { oauthReturnPath } from "@/lib/oauth-return-path";

export const Route = createFileRoute("/auth")({
  validateSearch: z.object({ redirect: z.string().optional(), next: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Entrar — AgendaPro Hair & Beauty" },
      { name: "description", content: "Acesso da equipe ao painel de agendamentos do salão." },
      { property: "og:title", content: "Entrar — AgendaPro Hair & Beauty" },
      { property: "og:description", content: "Acesso da equipe ao painel de agendamentos do salão." },
      { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const { redirect, next } = Route.useSearch();
  const returnPath = oauthReturnPath(next ?? redirect ?? "/dashboard");
  const [mode, setMode] = useState<"login" | "first" | "forgot">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [initialAvailable, setInitialAvailable] = useState(false);
  useEffect(() => {
    setReady(true);
    supabase.rpc("initial_access_available").then(({ data, error }) => setInitialAvailable(!error && data === true));
    supabase.auth.getSession().then(({ data }) => { if (data.session) navigate({ to: returnPath }); });
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!z.string().email().safeParse(email).success) return toast.error("Informe um e-mail válido.");
    setBusy(true);
    try {
      if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
        if (error) throw error;
        toast.success("Se o e-mail existir, enviamos um link para redefinir a senha.");
        setMode("login");
      } else if (mode === "first") {
        const available = await supabase.rpc("initial_access_available");
        if (available.error || !available.data) throw new Error("Primeiro acesso encerrado. Solicite uma conta ao administrador.");
        if (password.length < 8) return toast.error("A senha deve ter ao menos 8 caracteres.");
        const { data, error } = await supabase.auth.signUp({
          email, password, options: { emailRedirectTo: new URL(`/auth?next=${encodeURIComponent(returnPath)}`, window.location.origin).href, data: { full_name: name } },
        });
        if (error) throw error;
        if (!data.session) toast.success("Conta criada. Confirme seu e-mail para entrar.");
        else navigate({ to: returnPath });
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw new Error("E-mail ou senha incorretos.");
        navigate({ to: returnPath });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível concluir.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen md:grid-cols-2">
      <div className="relative hidden md:block">
        <img src={hero} alt="Interior de salão de beleza elegante" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-primary/80 to-transparent" />
        <div className="absolute bottom-10 left-10 text-primary-foreground">
          <div className="font-display text-5xl">AgendaPro</div>
          <p className="mt-2 max-w-xs text-primary-foreground/80">Agenda, clientes e WhatsApp do seu salão em um só lugar.</p>
        </div>
      </div>
      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm space-y-5">
          <div>
            <h1 className="text-4xl">{mode === "forgot" ? "Recuperar senha" : mode === "first" ? "Primeiro acesso" : "Entrar"}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {mode === "first" ? "Somente para o proprietário na configuração inicial. As contas seguintes são criadas pelo administrador." : "Acesso restrito à equipe do salão."}
            </p>
          </div>
          {mode === "first" && (
            <div className="space-y-2"><Label htmlFor="name">Nome</Label><Input id="name" value={name} onChange={(e) => setName(e.target.value)} required /></div>
          )}
          <div className="space-y-2"><Label htmlFor="email">E-mail</Label><Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
          {mode !== "forgot" && (
            <div className="space-y-2"><Label htmlFor="password">Senha</Label><Input id="password" type="password" autoComplete={mode === "first" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
          )}
          <Button type="submit" className="w-full" disabled={busy || !ready}>{busy ? "Aguarde…" : mode === "forgot" ? "Enviar link" : mode === "first" ? "Criar conta" : "Entrar"}</Button>
          <div className="flex justify-between text-sm">
            {mode === "login" ? (
              <>
                <Button variant="link" type="button" className="h-auto p-0 text-muted-foreground" onClick={() => setMode("forgot")}>Esqueci a senha</Button>
                {initialAvailable && <Button variant="link" type="button" className="h-auto p-0 text-muted-foreground" onClick={() => setMode("first")}>Primeiro acesso</Button>}
              </>
            ) : (
              <Button variant="link" type="button" className="h-auto p-0 text-muted-foreground" onClick={() => setMode("login")}>Voltar ao login</Button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
