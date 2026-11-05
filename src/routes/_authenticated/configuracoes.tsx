import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, AdminOnly } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useSettings } from "@/lib/queries";
import { WEEKDAYS } from "@/lib/tz";

export const Route = createFileRoute("/_authenticated/configuracoes")({
  head: () => ({ meta: [{ title: "Configurações — AgendaPro" }, { name: "description", content: "Dados e regras do estabelecimento." }, { property: "og:title", content: "Configurações — AgendaPro" }, { property: "og:description", content: "Dados e regras do estabelecimento." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => <AdminOnly><Config /></AdminOnly>,
});

type Day = { open: string; close: string } | null;

function Config() {
  const { data } = useSettings();
  const qc = useQueryClient();
  const [f, setF] = useState<Record<string, unknown> | null>(null);
  useEffect(() => { if (data && !f) setF({ ...data, holidaysText: (data.holidays ?? []).map((d) => d.split("-").reverse().join("/")).join(", ") }); }, [data, f]);
  if (!f) return <p className="text-muted-foreground">Carregando…</p>;
  const br = f.booking_rules as Record<string, number>;
  const ns = f.notification_settings as Record<string, unknown>;
  const oh = f.opening_rules as Record<string, Day>;
  const set = (k: string, v: unknown) => setF({ ...f, [k]: v });

  async function save() {
    const hol: string[] = [];
    for (const p of String(f!.holidaysText || "").split(",").map((s) => s.trim()).filter(Boolean)) {
      const m = p.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
      if (!m) return toast.error(`Data inválida em feriados: ${p} (use DD/MM/AAAA)`);
      hol.push(`${m[3]}-${m[2]}-${m[1]}`);
    }
    if (String(f!.business_name).trim().length < 2) return toast.error("Informe o nome comercial.");
    const { error } = await supabase.from("business_settings").update({
      business_name: String(f!.business_name), logo_url: (f!.logo_url as string) || null, address: (f!.address as string) || null,
      phone: (f!.phone as string) || null, whatsapp: (f!.whatsapp as string) || null, timezone: String(f!.timezone),
      opening_rules: oh, booking_rules: br, notification_settings: ns as never, holidays: hol,
    }).eq("id", String(f!.id));
    if (error) return toast.error("Não foi possível salvar.");
    toast.success("Configurações salvas.");
    qc.invalidateQueries({ queryKey: ["settings"] });
  }

  const num = (k: string, label: string) => (
    <div className="space-y-1"><Label htmlFor={k}>{label}</Label><Input id={k} type="number" min={0} value={br[k] ?? 0} onChange={(e) => set("booking_rules", { ...br, [k]: +e.target.value })} /></div>
  );

  return (
    <div className="space-y-4">
      <PageHeader title="Configurações"><Button onClick={save}>Salvar alterações</Button></PageHeader>
      <Card><CardHeader><CardTitle className="font-display text-2xl">Estabelecimento</CardTitle></CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          {[["business_name", "Nome comercial"], ["logo_url", "Logo (endereço https)"], ["address", "Endereço"], ["phone", "Telefone"], ["whatsapp", "WhatsApp"], ["timezone", "Fuso horário"]].map(([k, l]) => (
            <div key={k} className="space-y-1"><Label htmlFor={k}>{l}</Label><Input id={k} value={(f[k] as string) ?? ""} onChange={(e) => set(k, e.target.value)} /></div>
          ))}
        </CardContent></Card>
      <Card><CardHeader><CardTitle className="font-display text-2xl">Horário de funcionamento</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {WEEKDAYS.map((w, i) => {
            const d = oh[String(i)];
            return (
              <div key={w} className="flex flex-wrap items-center gap-2 text-sm">
                <label className="flex w-28 items-center gap-2"><Checkbox checked={!!d} onCheckedChange={(v) => set("opening_rules", { ...oh, [i]: v ? { open: "09:00", close: "19:00" } : null })} /> {w}</label>
                {d ? <>
                  <Input type="time" aria-label={`${w} abertura`} className="w-28" value={d.open} onChange={(e) => set("opening_rules", { ...oh, [i]: { ...d, open: e.target.value } })} />–
                  <Input type="time" aria-label={`${w} fechamento`} className="w-28" value={d.close} onChange={(e) => set("opening_rules", { ...oh, [i]: { ...d, close: e.target.value } })} />
                </> : <span className="text-muted-foreground">Fechado</span>}
              </div>
            );
          })}
          <div className="space-y-1 pt-2"><Label htmlFor="hol">Feriados e dias sem atendimento (DD/MM/AAAA, separados por vírgula)</Label><Input id="hol" value={String(f.holidaysText ?? "")} onChange={(e) => set("holidaysText", e.target.value)} /></div>
        </CardContent></Card>
      <Card><CardHeader><CardTitle className="font-display text-2xl">Regras de agendamento</CardTitle></CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-3">
          {num("min_advance_minutes", "Antecedência mínima (min)")}
          {num("max_days_ahead", "Limite de dias futuros")}
          {num("min_cancel_hours", "Prazo p/ cancelar/reagendar (h)")}
          {num("slot_step_minutes", "Intervalo entre horários (min)")}
          {num("tolerance_minutes", "Tolerância de atraso (min)")}
        </CardContent></Card>
      <Card><CardHeader><CardTitle className="font-display text-2xl">Mensagens e lembretes</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1"><Label htmlFor="cm">Mensagem de confirmação</Label><Textarea id="cm" value={String(ns.confirmation_message ?? "")} onChange={(e) => set("notification_settings", { ...ns, confirmation_message: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="rm">Mensagem de lembrete</Label><Textarea id="rm" value={String(ns.reminder_message ?? "")} onChange={(e) => set("notification_settings", { ...ns, reminder_message: e.target.value })} /></div>
          <div className="flex gap-4 text-sm">
            {[24, 2].map((h) => {
              const arr = (ns.reminders_hours as number[]) ?? [];
              return <label key={h} className="flex items-center gap-2"><Checkbox checked={arr.includes(h)} onCheckedChange={(v) => set("notification_settings", { ...ns, reminders_hours: v ? [...arr, h] : arr.filter((x) => x !== h) })} /> Lembrete {h}h antes</label>;
            })}
          </div>
        </CardContent></Card>
    </div>
  );
}
