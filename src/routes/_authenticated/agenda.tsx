import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AppointmentDialog, type NewApptPreset } from "@/components/appointment-dialog";
import { ProfessionalSelect } from "@/components/pickers";
import { useAppointments, useProfessionals, STATUS_LABEL } from "@/lib/queries";
import { addDaysIso, fmtDate, fmtTime, isoDay, todayIso, weekdayOf, zonedToUtc, WEEKDAYS } from "@/lib/tz";
import { REASON_LABEL } from "@/lib/availability";
import { getSlots } from "@/lib/slots";
import { useMe } from "@/hooks/use-me";
import { formatPhone, maskPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { useWebMCP } from "use-webmcp-tool";
import { runWebMCPTool } from "@/lib/webmcp-telemetry";

export const Route = createFileRoute("/_authenticated/agenda")({
  validateSearch: z.object({ novo: z.boolean().optional() }),
  head: () => ({ meta: [{ title: "Agenda — AgendaPro" }, { name: "description", content: "Agenda diária, semanal e mensal." }, { property: "og:title", content: "Agenda — AgendaPro" }, { property: "og:description", content: "Agenda diária, semanal e mensal." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Agenda,
});

type View = "day" | "week" | "month";
type Appt = NonNullable<ReturnType<typeof useAppointments>["data"]>[number];

function Agenda() {
  const { data: me } = useMe();
  const { novo } = Route.useSearch();
  const [view, setView] = useState<View>("day");
  const [date, setDate] = useState(todayIso());
  const [pro, setPro] = useState("");
  const [status, setStatus] = useState("all");
  const [preset, setPreset] = useState<NewApptPreset | null>(null);
  const [detail, setDetail] = useState<Appt | null>(null);
  const pros = useProfessionals();
  const lockPro = me && !me.isAdmin ? me.professionalId : null;
  useEffect(() => { if (novo) setPreset({ date: todayIso() }); }, [novo]);

  const range = useMemo(() => {
    if (view === "day") return [date, addDaysIso(date, 1)];
    if (view === "week") { const s = addDaysIso(date, -weekdayOf(date)); return [s, addDaysIso(s, 7)]; }
    const s = date.slice(0, 8) + "01"; const n = new Date(`${s}T12:00:00Z`); n.setUTCMonth(n.getUTCMonth() + 1);
    return [s, n.toISOString().slice(0, 10)];
  }, [view, date]);
  const appts = useAppointments(zonedToUtc(range[0], "00:00").toISOString(), zonedToUtc(range[1], "00:00").toISOString(), (lockPro ?? pro) || undefined);
  const list = (appts.data ?? []).filter((a) => status === "all" || a.status === status);

  const shift = (n: number) => {
    if (view === "day") setDate(addDaysIso(date, n));
    else if (view === "week") setDate(addDaysIso(date, 7 * n));
    else { const d = new Date(`${date.slice(0, 8)}01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); setDate(d.toISOString().slice(0, 10)); }
  };
  const visiblePros = (pros.data ?? []).filter((p) => p.active && (lockPro ? p.id === lockPro : !pro || p.id === pro));
  useWebMCP({
    name: "read_visible_agenda",
    description: "Consulta os agendamentos visíveis na agenda atual, respeitando data, profissional e status selecionados.",
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    enabled: me?.hasAccess === true && appts.isSuccess && pros.isSuccess,
    execute: () => runWebMCPTool("read_visible_agenda", () => {
      if (!me?.hasAccess || !appts.isSuccess) throw new Error("Agenda indisponível.");
      return list.length ? list.slice(0, 100).map(a => `${a.id}: ${fmtDate(a.start_at)} ${fmtTime(a.start_at)} — ${a.professionals?.full_name ?? ""} — ${a.services?.name ?? ""} — ${STATUS_LABEL[a.status]}`).join("\n") + (list.length > 100 ? "\nLista limitada aos primeiros 100 agendamentos." : "") : "Nenhum agendamento nesta visualização.";
    }),
  });

  return (
    <div>
      <PageHeader title="Agenda" subtitle={view === "month" ? fmtDate(zonedToUtc(date, "12:00")).slice(3) : `${fmtDate(zonedToUtc(range[0], "12:00"))}${view === "week" ? " – " + fmtDate(zonedToUtc(addDaysIso(range[1], -1), "12:00")) : ""}`}>
        <Button onClick={() => setPreset({ date, professionalId: lockPro ?? (pro || undefined) })}><Plus /> Novo</Button>
      </PageHeader>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Tabs value={view} onValueChange={(v) => setView(v as View)}>
          <TabsList><TabsTrigger value="day">Dia</TabsTrigger><TabsTrigger value="week">Semana</TabsTrigger><TabsTrigger value="month">Mês</TabsTrigger></TabsList>
        </Tabs>
        <Button variant="outline" size="icon" aria-label="Anterior" onClick={() => shift(-1)}><ChevronLeft /></Button>
        <Button variant="outline" size="sm" onClick={() => setDate(todayIso())}>Hoje</Button>
        <Button variant="outline" size="icon" aria-label="Próximo" onClick={() => shift(1)}><ChevronRight /></Button>
        <Input type="date" aria-label="Ir para data" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="w-auto" />
        {!lockPro && <ProfessionalSelect value={pro} onChange={setPro} allowAll />}
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-40" aria-label="Status"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">Todos os status</SelectItem>{Object.entries(STATUS_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <Legend />

      {view === "day" && <DayView date={date} pros={visiblePros} appts={list} onSlot={(t, p) => setPreset({ date, time: t, professionalId: p })} onOpen={setDetail} />}
      {view === "week" && (
        <div className="grid gap-2 md:grid-cols-7">
          {Array.from({ length: 7 }, (_, i) => addDaysIso(range[0], i)).map((d) => (
            <div key={d} className="min-h-32 rounded-md border bg-card p-2">
              <button className={cn("mb-2 text-sm font-medium", d === todayIso() && "text-accent")} onClick={() => { setDate(d); setView("day"); }}>{WEEKDAYS[weekdayOf(d)].slice(0, 3)} {d.slice(8)}/{d.slice(5, 7)}</button>
              <div className="space-y-1">{list.filter((a) => isoDay(a.start_at) === d).map((a) => <ApptChip key={a.id} a={a} onOpen={setDetail} />)}</div>
            </div>
          ))}
        </div>
      )}
      {view === "month" && <MonthView start={range[0]} end={range[1]} appts={list} onPick={(d) => { setDate(d); setView("day"); }} />}

      {preset && <AppointmentDialog open={!!preset} onOpenChange={(v) => !v && setPreset(null)} preset={preset} lockProfessional={lockPro} />}
      <DetailDialog appt={detail} onClose={() => setDetail(null)} isAdmin={!!me?.isAdmin} />
    </div>
  );
}

function Legend() {
  return (
    <div className="mb-3 flex flex-wrap gap-3 text-xs text-muted-foreground" aria-label="Legenda">
      <span className="rounded border border-dashed px-2 py-0.5">Livre</span>
      {Object.entries(STATUS_LABEL).map(([k, v]) => <span key={k} className={`status-${k} rounded px-2 py-0.5`}>{v}</span>)}
    </div>
  );
}

function ApptChip({ a, onOpen }: { a: Appt; onOpen: (a: Appt) => void }) {
  return (
    <button onClick={() => onOpen(a)} className={`status-${a.status} block w-full rounded px-2 py-1 text-left text-xs`}>
      <span className="font-semibold">{fmtTime(a.start_at)}</span> {a.customers?.full_name}<br />
      <span className="text-muted-foreground">{a.services?.name}</span>
    </button>
  );
}

function DayView({ date, pros, appts, onSlot, onOpen }: { date: string; pros: { id: string; full_name: string }[]; appts: Appt[]; onSlot: (t: string, p: string) => void; onOpen: (a: Appt) => void }) {
  const hours = Array.from({ length: 28 }, (_, i) => { const m = 7 * 60 + i * 30; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${m % 60 === 0 ? "00" : "30"}`; });
  if (pros.length === 0) return <p className="text-muted-foreground">Cadastre profissionais ativos para ver a agenda.</p>;
  return (
    <div className="overflow-x-auto rounded-md border bg-card">
      <div className="grid min-w-[480px]" style={{ gridTemplateColumns: `60px repeat(${pros.length}, minmax(160px, 1fr))` }}>
        <div className="border-b" />
        {pros.map((p) => <div key={p.id} className="border-b border-l p-2 text-sm font-medium">{p.full_name}</div>)}
        {hours.map((h) => (
          <div key={h} className="contents">
            <div className="border-b px-2 py-1 text-xs text-muted-foreground">{h}</div>
            {pros.map((p) => {
              const here = appts.filter((a) => a.professional_id === p.id && fmtTime(a.start_at) >= h && fmtTime(a.start_at) < addHalf(h) && isoDay(a.start_at) === date);
              return (
                <div key={p.id} className="min-h-10 border-b border-l p-0.5">
                  {here.length ? here.map((a) => <ApptChip key={a.id} a={a} onOpen={onOpen} />) : (
                    <button aria-label={`Novo agendamento ${h} com ${p.full_name}`} onClick={() => onSlot(h, p.id)} className="h-full min-h-9 w-full rounded border border-dashed border-transparent hover:border-border hover:bg-muted/60" />
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
const addHalf = (h: string) => { const [a, b] = h.split(":").map(Number); const m = a * 60 + b + 30; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };

function MonthView({ start, end, appts, onPick }: { start: string; end: string; appts: Appt[]; onPick: (d: string) => void }) {
  const first = weekdayOf(start);
  const days: string[] = [];
  for (let d = start; d < end; d = addDaysIso(d, 1)) days.push(d);
  return (
    <div className="grid grid-cols-7 gap-1">
      {WEEKDAYS.map((w) => <div key={w} className="p-1 text-center text-xs text-muted-foreground">{w.slice(0, 3)}</div>)}
      {Array.from({ length: first }).map((_, i) => <div key={"e" + i} />)}
      {days.map((d) => {
        const items = appts.filter((a) => isoDay(a.start_at) === d);
        const active = items.filter((a) => a.status !== "cancelled").length;
        return (
          <button key={d} onClick={() => onPick(d)} className={cn("min-h-16 rounded-md border bg-card p-1 text-left text-xs hover:bg-muted", d === todayIso() && "border-accent")}>
            <div className="font-medium">{d.slice(8)}</div>
            {active > 0 && <div className="mt-1 rounded bg-info/15 px-1">{active} agend.</div>}
            {items.length - active > 0 && <div className="mt-0.5 text-muted-foreground">{items.length - active} cancel.</div>}
          </button>
        );
      })}
    </div>
  );
}

function DetailDialog({ appt, onClose, isAdmin }: { appt: Appt | null; onClose: () => void; isAdmin: boolean }) {
  const qc = useQueryClient();
  const [reason, setReason] = useState("");
  const [rDate, setRDate] = useState("");
  const [rTime, setRTime] = useState("");
  const [slots, setSlots] = useState<string[]>([]);
  useEffect(() => { if (appt) { setRDate(isoDay(appt.start_at)); setRTime(""); setReason(""); } }, [appt]);
  useEffect(() => {
    if (!appt || !rDate) return;
    getSlots(supabase, { professionalId: appt.professional_id, serviceId: appt.service_id, date: rDate, ignoreAppointmentId: appt.id }).then(setSlots);
  }, [appt, rDate]);
  if (!appt) return null;
  const active = ["pending", "confirmed"].includes(appt.status);

  async function setStatus(s: "confirmed" | "completed" | "cancelled" | "no_show") {
    const { data, error } = await supabase.rpc("set_appointment_status", { _id: appt!.id, _status: s, _reason: reason || undefined });
    const r = data as { ok: boolean; reason?: string } | null;
    if (error || !r?.ok) return toast.error(REASON_LABEL[r?.reason ?? ""] ?? "Não foi possível atualizar.");
    toast.success("Agendamento atualizado.");
    qc.invalidateQueries({ queryKey: ["appointments"] });
    onClose();
  }
  async function reschedule() {
    if (!rTime) return toast.error("Escolha o novo horário.");
    const { data, error } = await supabase.rpc("reschedule_appointment", { _id: appt!.id, _start: zonedToUtc(rDate, rTime).toISOString() });
    const r = data as { ok: boolean; reason?: string } | null;
    if (error || !r?.ok) return toast.error(REASON_LABEL[r?.reason ?? ""] ?? "Não foi possível reagendar.");
    toast.success("Reagendado.");
    qc.invalidateQueries({ queryKey: ["appointments"] });
    onClose();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader><DialogTitle className="font-display text-2xl">{appt.customers?.full_name}</DialogTitle></DialogHeader>
        <dl className="grid grid-cols-3 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Data</dt><dd className="col-span-2">{fmtDate(appt.start_at)} {fmtTime(appt.start_at)}–{fmtTime(appt.end_at)}</dd>
          <dt className="text-muted-foreground">Serviço</dt><dd className="col-span-2">{appt.services?.name} ({appt.services?.duration_minutes} min)</dd>
          <dt className="text-muted-foreground">Profissional</dt><dd className="col-span-2">{appt.professionals?.full_name}</dd>
          <dt className="text-muted-foreground">Telefone</dt><dd className="col-span-2">{appt.customers?.phone_e164 ? (isAdmin ? formatPhone(appt.customers.phone_e164) : maskPhone(appt.customers.phone_e164)) : "—"}</dd>
          <dt className="text-muted-foreground">Status</dt><dd className="col-span-2">{STATUS_LABEL[appt.status]} · origem {appt.source === "whatsapp" ? "WhatsApp" : appt.source === "online" ? "página online" : "painel"}</dd>
          {appt.internal_notes && <><dt className="text-muted-foreground">Obs.</dt><dd className="col-span-2">{appt.internal_notes}</dd></>}
          {appt.cancellation_reason && <><dt className="text-muted-foreground">Motivo</dt><dd className="col-span-2">{appt.cancellation_reason}</dd></>}
        </dl>
        {active && (
          <div className="space-y-4 border-t pt-4">
            <div className="flex flex-wrap gap-2">
              {appt.status === "pending" && <Button size="sm" onClick={() => setStatus("confirmed")}>Confirmar</Button>}
              <Button size="sm" variant="secondary" onClick={() => setStatus("completed")}>Concluir</Button>
              <Button size="sm" variant="outline" onClick={() => setStatus("no_show")}>Registrar falta</Button>
            </div>
            <div className="space-y-2">
              <div className="text-sm font-medium">Reagendar</div>
              <Input type="date" aria-label="Nova data" value={rDate} onChange={(e) => setRDate(e.target.value)} />
              <div className="flex flex-wrap gap-1">{slots.length === 0 ? <span className="text-xs text-muted-foreground">Sem horários livres.</span> : slots.map((t) => <Button key={t} size="sm" variant={t === rTime ? "default" : "outline"} onClick={() => setRTime(t)}>{t}</Button>)}</div>
              <Button size="sm" variant="outline" onClick={reschedule}>Salvar novo horário</Button>
            </div>
            <div className="space-y-2">
              <Input placeholder="Motivo do cancelamento (opcional)" aria-label="Motivo do cancelamento" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
              <Button size="sm" variant="destructive" onClick={() => setStatus("cancelled")}>Cancelar agendamento</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
