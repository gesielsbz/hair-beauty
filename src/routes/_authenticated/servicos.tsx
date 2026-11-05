import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, AdminOnly } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useServices, useProfessionals } from "@/lib/queries";
import { brl } from "@/lib/tz";

export const Route = createFileRoute("/_authenticated/servicos")({
  head: () => ({ meta: [{ title: "Serviços — AgendaPro" }, { name: "description", content: "Serviços, duração e preços." }, { property: "og:title", content: "Serviços — AgendaPro" }, { property: "og:description", content: "Serviços, duração e preços." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => <AdminOnly><Servicos /></AdminOnly>,
});

type Svc = NonNullable<ReturnType<typeof useServices>["data"]>[number];

function Servicos() {
  const { data } = useServices();
  const [edit, setEdit] = useState<Partial<Svc> | null>(null);
  return (
    <div>
      <PageHeader title="Serviços" subtitle="Os valores iniciais são exemplos. Revise duração e preço antes de operar.">
        <Button onClick={() => setEdit({ name: "", duration_minutes: 30, price_cents: 0, buffer_before_minutes: 0, buffer_after_minutes: 0, active: true, professional_services: [] })}><Plus /> Novo serviço</Button>
      </PageHeader>
      <div className="grid gap-3 md:grid-cols-3">
        {(data ?? []).map((s) => (
          <Card key={s.id} className={s.active ? "" : "opacity-60"}>
            <CardContent className="space-y-2 p-5">
              <div className="flex items-start justify-between"><h2 className="text-2xl">{s.name}</h2>{!s.active && <Badge variant="outline">Inativo</Badge>}</div>
              <p className="text-sm text-muted-foreground">{s.description}</p>
              <div className="text-sm">{s.duration_minutes} min · <strong>{brl(s.price_cents)}</strong>{(s.buffer_before_minutes || s.buffer_after_minutes) ? ` · intervalo ${s.buffer_before_minutes}/${s.buffer_after_minutes} min` : ""}</div>
              <div className="text-xs text-muted-foreground">{s.professional_services.length} profissional(is) habilitado(s)</div>
              <Button size="sm" variant="outline" onClick={() => setEdit(s)}>Editar</Button>
            </CardContent>
          </Card>
        ))}
      </div>
      {edit && <ServiceForm s={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function ServiceForm({ s, onClose }: { s: Partial<Svc>; onClose: () => void }) {
  const qc = useQueryClient();
  const pros = useProfessionals();
  const [f, setF] = useState({ name: s.name ?? "", description: s.description ?? "", duration: s.duration_minutes ?? 30, price: ((s.price_cents ?? 0) / 100).toFixed(2).replace(".", ","), bb: s.buffer_before_minutes ?? 0, ba: s.buffer_after_minutes ?? 0, active: s.active ?? true });
  const [linked, setLinked] = useState<string[]>((s.professional_services ?? []).map((p) => p.professional_id));
  async function save() {
    const price = Math.round(parseFloat(f.price.replace(/\./g, "").replace(",", ".")) * 100);
    if (f.name.trim().length < 2) return toast.error("Informe o nome.");
    if (!(f.duration >= 5 && f.duration <= 600)) return toast.error("Duração entre 5 e 600 minutos.");
    if (!Number.isFinite(price) || price < 0) return toast.error("Preço inválido.");
    const row = { name: f.name.trim(), description: f.description || null, duration_minutes: f.duration, price_cents: price, buffer_before_minutes: f.bb, buffer_after_minutes: f.ba, active: f.active };
    const res = s.id ? await supabase.from("services").update(row).eq("id", s.id).select("id").single() : await supabase.from("services").insert(row).select("id").single();
    if (res.error) return toast.error("Não foi possível salvar.");
    const id = res.data.id;
    await supabase.from("professional_services").delete().eq("service_id", id);
    if (linked.length) await supabase.from("professional_services").insert(linked.map((p) => ({ professional_id: p, service_id: id })));
    toast.success("Serviço salvo.");
    qc.invalidateQueries({ queryKey: ["services"] }); qc.invalidateQueries({ queryKey: ["professionals"] });
    onClose();
  }
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle className="font-display text-2xl">{s.id ? "Editar serviço" : "Novo serviço"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1"><Label htmlFor="sn">Nome</Label><Input id="sn" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="sd">Descrição</Label><Textarea id="sd" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1"><Label htmlFor="sdu">Duração (min)</Label><Input id="sdu" type="number" min={5} value={f.duration} onChange={(e) => setF({ ...f, duration: +e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="sp">Preço (R$)</Label><Input id="sp" inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="sbb">Intervalo antes (min)</Label><Input id="sbb" type="number" min={0} value={f.bb} onChange={(e) => setF({ ...f, bb: +e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="sba">Intervalo depois (min)</Label><Input id="sba" type="number" min={0} value={f.ba} onChange={(e) => setF({ ...f, ba: +e.target.value })} /></div>
          </div>
          <fieldset className="space-y-1"><legend className="text-sm font-medium">Profissionais habilitados</legend>
            {(pros.data ?? []).map((p) => (
              <label key={p.id} className="flex items-center gap-2 text-sm"><Checkbox checked={linked.includes(p.id)} onCheckedChange={(v) => setLinked(v ? [...linked, p.id] : linked.filter((x) => x !== p.id))} /> {p.full_name}</label>
            ))}
            {pros.data?.length === 0 && <p className="text-xs text-muted-foreground">Nenhum profissional cadastrado.</p>}
          </fieldset>
          <label className="flex items-center gap-2 text-sm"><Switch checked={f.active} onCheckedChange={(v) => setF({ ...f, active: v })} /> Ativo</label>
        </div>
        <DialogFooter><Button onClick={save}>Salvar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
