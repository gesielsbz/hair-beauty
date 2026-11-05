import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  LayoutDashboard, CalendarDays, Users, Scissors, UserRound, Settings, BarChart3, MessageCircle, ShieldCheck, LogOut, Images,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/hooks/use-me";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/dashboard", label: "Início", icon: LayoutDashboard, admin: false, mobile: true },
  { to: "/agenda", label: "Agenda", icon: CalendarDays, admin: false, mobile: true },
  { to: "/portfolio", label: "Portfólio", icon: Images, admin: false, mobile: true },
  { to: "/clientes", label: "Clientes", icon: Users, admin: true, mobile: true },
  { to: "/servicos", label: "Serviços", icon: Scissors, admin: true, mobile: false },
  { to: "/profissionais", label: "Profissionais", icon: UserRound, admin: true, mobile: false },
  { to: "/relatorios", label: "Relatórios", icon: BarChart3, admin: true, mobile: false },
  { to: "/whatsapp", label: "WhatsApp", icon: MessageCircle, admin: true, mobile: true },
  { to: "/usuarios", label: "Usuários", icon: ShieldCheck, admin: true, mobile: false },
  { to: "/configuracoes", label: "Configurações", icon: Settings, admin: true, mobile: true },
] as const;

export function AppShell() {
  const { data: me, isLoading } = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  if (isLoading) return <div className="grid min-h-screen place-items-center text-muted-foreground">Carregando…</div>;
  if (!me?.hasAccess)
    return (
      <div className="grid min-h-screen place-items-center px-6 text-center">
        <div className="max-w-sm space-y-4">
          <h1 className="text-3xl">Acesso pendente</h1>
          <p className="text-muted-foreground">Sua conta ainda não foi liberada. Peça ao administrador do salão para conceder acesso.</p>
          <Button variant="outline" onClick={signOut}>Sair</Button>
        </div>
      </div>
    );

  const items = NAV.filter((n) => !n.admin || me.isAdmin);
  return (
    <div className="min-h-screen md:grid md:grid-cols-[240px_1fr]">
      <aside className="sticky top-0 hidden h-screen flex-col bg-sidebar text-sidebar-foreground md:flex">
        <div className="px-6 py-7">
          <div className="font-display text-2xl text-sidebar-primary">AgendaPro</div>
          <div className="text-xs uppercase tracking-[0.2em] text-sidebar-foreground/60">Hair & Beauty</div>
        </div>
        <nav aria-label="Principal" className="flex-1 space-y-1 px-3">
          {items.map((n) => (
            <Link key={n.to} to={n.to}
              className={cn("flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors hover:bg-sidebar-accent",
                path.startsWith(n.to) && "bg-sidebar-accent text-sidebar-primary")}>
              <n.icon className="size-4" aria-hidden /> {n.label}
            </Link>
          ))}
        </nav>
        <div className="border-t border-sidebar-border p-4 text-sm">
          <div className="truncate">{me.name || me.email}</div>
          <div className="text-xs text-sidebar-foreground/60">{me.isAdmin ? "Administrador" : "Profissional"}</div>
          <button onClick={signOut} className="mt-3 flex items-center gap-2 text-sidebar-foreground/80 hover:text-sidebar-primary">
            <LogOut className="size-4" aria-hidden /> Sair
          </button>
        </div>
      </aside>

      <div className="flex min-h-screen flex-col pb-20 md:pb-0">
        <header className="flex items-center justify-between border-b bg-card px-4 py-3 md:hidden">
          <span className="font-display text-xl">AgendaPro</span>
          <Button variant="ghost" size="sm" onClick={signOut} aria-label="Sair"><LogOut /></Button>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 p-4 md:p-8"><Outlet /></main>
      </div>

      <nav aria-label="Navegação móvel" className="fixed inset-x-0 bottom-0 z-40 flex justify-around border-t bg-card md:hidden">
        {items.filter((n) => n.mobile).map((n) => (
          <Link key={n.to} to={n.to}
            className={cn("flex flex-1 flex-col items-center gap-1 py-2 text-[11px] text-muted-foreground", path.startsWith(n.to) && "text-accent")}>
            <n.icon className="size-5" aria-hidden /> {n.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-3xl md:text-4xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

export function AdminOnly({ children }: { children: React.ReactNode }) {
  const { data: me } = useMe();
  if (!me?.isAdmin) return <p className="text-muted-foreground">Esta área é restrita ao administrador.</p>;
  return <>{children}</>;
}
