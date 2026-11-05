import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Download } from "lucide-react";
import { PageHeader, AdminOnly } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ProfessionalSelect } from "@/components/pickers";
import { useAppointments, STATUS_LABEL } from "@/lib/queries";
import { addDaysIso, brl, fmtDate, fmtTime, todayIso, zonedToUtc } from "@/lib/tz";

export const Route = createFileRoute("/_authenticated/relatorios")({
  head: () => ({ meta: [{ title: "Relatórios — AgendaPro" }, { name: "description", content: "Relatórios de atendimentos por período." }, { property: "og:title", content: "Relatórios — AgendaPro" }, { property: "og:description", content: "Relatórios de atendimentos por período." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => <AdminOnly><Relatorios /></AdminOnly>,
});

function Relatorios() {
  const [from, setFrom] = useState(todayIso().slice(0, 8) + "01");
  const [to, setTo] = useState(todayIso());
  const [pro, setPro] = useState("");
  const q = useAppointments(zonedToUtc(from, "00:00").toISOString(), zonedToUtc(addDaysIso(to, 1), "00:00").toISOString(), pro || undefined);
  const rows = q.data ?? [];
  const count = (s: string) => rows.filter((r) => r.status === s).length;
  const completed = rows.filter((r) => r.status === "completed");
  const estimated = completed.reduce((s, r) => s + (r.services?.price_cents ?? 0), 0);
  const group = (key: (r: (typeof rows)[number]) => string) => Object.entries(rows.reduce<Record<string, number>>((m, r) => { const k = key(r); m[k] = (m[k] ?? 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]);

  function exportCsv() {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const lines = [["Data", "Hora", "Cliente", "Serviço", "Profissional", "Status", "Origem", "Valor estimado (R$)"].join(";"),
      ...rows.map((r) => [fmtDate(r.start_at), fmtTime(r.start_at), r.customers?.full_name ?? "", r.services?.name ?? "", r.professionals?.full_name ?? "", STATUS_LABEL[r.status], r.source, ((r.services?.price_cents ?? 0) / 100).toFixed(2).replace(".", ",")].map((v) => esc(String(v))).join(";"))];
    const blob = new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `relatorio_${from}_${to}.csv`; a.click();
  }

  return (
    <div>
      <PageHeader title="Relatórios" subtitle="Faturamento estimado = soma dos preços de serviços concluídos. Não representa pagamentos recebidos.">
        <Button variant="outline" onClick={exportCsv}><Download /> Exportar CSV</Button>
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <Input type="date" aria-label="De" value={from} onChange={(e) => setFrom(e.target.value)} className="w-auto" />
        <Input type="date" aria-label="Até" value={to} onChange={(e) => setTo(e.target.value)} className="w-auto" />
        <ProfessionalSelect value={pro} onChange={setPro} allowAll />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[["Total", rows.length], ["Concluídos", count("completed")], ["Cancelamentos", count("cancelled")], ["Faltas", count("no_show")], ["Faturamento estimado", brl(estimated)]].map(([l, v]) => (
          <Card key={l}><CardContent className="p-4"><div className="text-xs uppercase tracking-wider text-muted-foreground">{l}</div><div className="mt-1 font-display text-3xl">{v}</div></CardContent></Card>
        ))}
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {[["Serviços", group((r) => r.services?.name ?? "—")], ["Por profissional", group((r) => r.professionals?.full_name ?? "—")]].map(([t, g]) => (
          <Card key={t as string}><CardHeader><CardTitle className="font-display text-2xl">{t as string}</CardTitle></CardHeader>
            <CardContent className="space-y-2">{(g as [string, number][]).map(([k, v]) => (
              <div key={k}><div className="flex justify-between text-sm"><span>{k}</span><span>{v}</span></div>
                <div className="h-2 rounded bg-muted"><div className="h-2 rounded bg-accent" style={{ width: `${(v / Math.max(1, rows.length)) * 100}%` }} /></div></div>
            ))}{(g as unknown[]).length === 0 && <p className="text-sm text-muted-foreground">Sem dados no período.</p>}</CardContent></Card>
        ))}
      </div>
    </div>
  );
}
