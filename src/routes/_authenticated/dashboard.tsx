import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { CalendarPlus, CalendarDays, Users, Scissors } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/app-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAppointments, useProfessionals, useServices, STATUS_LABEL } from "@/lib/queries";
import { addDaysIso, fmtTime, todayIso, zonedToUtc } from "@/lib/tz";
import { getSlots } from "@/lib/slots";
import { ProfessionalSelect } from "@/components/pickers";
import { useMe } from "@/hooks/use-me";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Início — AgendaPro" }, { name: "description", content: "Resumo do dia do salão." }, { property: "og:title", content: "Início — AgendaPro" }, { property: "og:description", content: "Resumo do dia do salão." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Dashboard,
});

function Dashboard() {
  const { data: me } = useMe();
  const [date, setDate] = useState(todayIso());
  const [pro, setPro] = useState<string>("");
  const from = zonedToUtc(date, "00:00").toISOString();
  const to = zonedToUtc(addDaysIso(date, 1), "00:00").toISOString();
  const day = useAppointments(from, to, pro || undefined);
  const monthFrom = zonedToUtc(date.slice(0, 8) + "01", "00:00").toISOString();
  const period = useAppointments(monthFrom, to, pro || undefined);
  const pros = useProfessionals();
  const services = useServices();

  const customers = useQuery({
    queryKey: ["customers-count"],
    enabled: !!me?.isAdmin,
    queryFn: async () => (await supabase.from("customers").select("id", { count: "exact", head: true })).count ?? 0,
  });

  const freeSlots = useQuery({
    queryKey: ["free-slots", date, pro, pros.data?.length, services.data?.length, day.dataUpdatedAt],
    enabled: !!pros.data && !!services.data,
    queryFn: async () => {
      const list = (pros.data ?? []).filter((p) => p.active && (!pro || p.id === pro));
      const shortest = [...(services.data ?? [])].filter((s) => s.active).sort((a, b) => a.duration_minutes - b.duration_minutes)[0];
      if (!shortest) return 0;
      let total = 0;
      for (const p of list) {
        if (!p.professional_services.some((x) => x.service_id === shortest.id)) continue;
        total += (await getSlots(supabase, { professionalId: p.id, serviceId: shortest.id, date })).length;
      }
      return { total, service: shortest.name };
    },
  });

  const appts = day.data ?? [];
  const now = Date.now();
  const upcoming = appts.filter((a) => +new Date(a.start_at) >= now && ["pending", "confirmed"].includes(a.status));
  const confirmed = (period.data ?? []).filter((a) => a.status === "confirmed").length;
  const cancelled = (period.data ?? []).filter((a) => a.status === "cancelled").length;
  const fs = freeSlots.data;

  return (
    <div>
      <PageHeader title="Bom trabalho hoje" subtitle="Indicadores calculados com os dados reais do salão.">
        <Input type="date" aria-label="Data" value={date} onChange={(e) => setDate(e.target.value)} className="w-auto" />
        {me?.isAdmin && <ProfessionalSelect value={pro} onChange={setPro} allowAll />}
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Agendamentos do dia" value={appts.filter((a) => a.status !== "cancelled").length} />
        <Stat label="Próximos" value={upcoming.length} />
        <Stat label="Confirmados no mês" value={confirmed} />
        <Stat label="Cancelamentos no mês" value={cancelled} />
        {me?.isAdmin ? <Stat label="Clientes cadastrados" value={customers.data ?? "—"} /> :
          <Stat label="Horários livres" value={typeof fs === "object" ? fs.total : "—"} />}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button asChild variant="default"><Link to="/agenda" search={{ novo: true }}><CalendarPlus /> Novo agendamento</Link></Button>
        <Button asChild variant="outline"><Link to="/agenda"><CalendarDays /> Agenda</Link></Button>
        {me?.isAdmin && <>
          <Button asChild variant="outline"><Link to="/clientes"><Users /> Clientes</Link></Button>
          <Button asChild variant="outline"><Link to="/servicos"><Scissors /> Serviços</Link></Button>
        </>}
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <Card className="md:col-span-2">
          <CardHeader><CardTitle className="font-display text-2xl">Agenda do dia</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {day.isLoading && <p className="text-muted-foreground">Carregando…</p>}
            {!day.isLoading && appts.length === 0 && <p className="text-muted-foreground">Nenhum agendamento nesta data.</p>}
            {appts.map((a) => (
              <div key={a.id} className={`status-${a.status} flex items-center justify-between rounded-md px-3 py-2`}>
                <div>
                  <div className="font-medium">{fmtTime(a.start_at)} · {a.customers?.full_name}</div>
                  <div className="text-xs text-muted-foreground">{a.services?.name} com {a.professionals?.full_name}</div>
                </div>
                <span className="text-xs">{STATUS_LABEL[a.status]}</span>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="font-display text-2xl">Horários livres</CardTitle></CardHeader>
          <CardContent>
            {typeof fs === "object" ? (
              <p><span className="font-display text-5xl">{fs.total}</span><br /><span className="text-sm text-muted-foreground">vagas para “{fs.service}” (serviço mais curto)</span></p>
            ) : <p className="text-sm text-muted-foreground">Cadastre serviços, profissionais e jornadas para calcular.</p>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <Card><CardContent className="p-4">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-1 font-display text-4xl">{value}</div>
    </CardContent></Card>
  );
}
