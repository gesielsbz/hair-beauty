import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, AdminOnly } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useProfessionals, useServices } from "@/lib/queries";
import { WEEKDAYS, fmtDateTime, zonedToUtc } from "@/lib/tz";
import { normalizePhone, formatPhone } from "@/lib/phone";
import { PortfolioEditor } from "@/components/portfolio-editor";
import { MediaUpload } from "@/components/media-upload";

export const Route = createFileRoute("/_authenticated/profissionais")({
  head: () => ({ meta: [{ title: "Profissionais — AgendaPro" }, { name: "description", content: "Equipe, jornadas e folgas." }, { property: "og:title", content: "Profissionais — AgendaPro" }, { property: "og:description", content: "Equipe, jornadas e folgas." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => <AdminOnly><Profissionais /></AdminOnly>,
});

type Pro = NonNullable<ReturnType<typeof useProfessionals>["data"]>[number];

function Profissionais() {
  const { data } = useProfessionals();
  const [edit, setEdit] = useState<Partial<Pro> | null>(null);
  return (
    <div>
      <PageHeader title="Profissionais" subtitle="Cada profissional tem sua própria jornada, serviços e bloqueios.">
        <Button onClick={() => setEdit({ full_name: "", active: true, professional_services: [] })}><Plus /> Novo profissional</Button>
      </PageHeader>
      <div className="grid gap-3 md:grid-cols-3">
        {(data ?? []).map((p) => (
          <Card key={p.id} className={p.active ? "" : "opacity-60"}>
            <CardContent className="flex items-center gap-4 p-5">
              <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-full bg-secondary font-display text-2xl">
                {p.photo_url ? <img src={p.photo_url} alt="" className="h-full w-full object-cover" /> : p.full_name[0]}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><h2 className="truncate text-xl">{p.full_name}</h2>{!p.active && <Badge variant="outline">Inativo</Badge>}</div>
                <div className="text-xs text-muted-foreground">{p.professional_services.length} serviço(s){p.phone ? " · " + formatPhone(p.phone) : ""}</div>
                <div className="mt-2 flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => setEdit(p)}>Gerenciar</Button>
                  {p.slug && p.active && p.online_booking && <Button size="sm" variant="ghost" onClick={() => { navigator.clipboard?.writeText(`${window.location.origin}/agendar/${p.slug}`); toast.success("Link da página copiado."); }}>Copiar link</Button>}</div>
              </div>
            </CardContent>
          </Card>
        ))}
        {data?.length === 0 && <p className="text-muted-foreground">Nenhum profissional cadastrado.</p>}
      </div>
      {edit && <ProForm p={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function ProForm({ p, onClose }: { p: Partial<Pro>; onClose: () => void }) {
  const qc = useQueryClient();
  const services = useServices();
  const [f, setF] = useState({ full_name: p.full_name ?? "", phone: p.phone ? formatPhone(p.phone) : "", photo_url: p.photo_url ?? "", active: p.active ?? true, bio: p.bio ?? "", cover_url: p.cover_url ?? "", online_booking: p.online_booking ?? true, slug: p.slug ?? "" });
  const [linked, setLinked] = useState<string[]>((p.professional_services ?? []).map((x) => x.service_id));
  const [id, setId] = useState(p.id);
  const [mediaBusy, setMediaBusy] = useState(0);

  async function save() {
    if (f.full_name.trim().length < 2) return toast.error("Informe o nome.");
    const phone = f.phone ? normalizePhone(f.phone) : null;
    if (f.phone && !phone) return toast.error("Telefone inválido.");
    if (f.photo_url && !/^(https:\/\/|\/api\/public\/media\/)/.test(f.photo_url)) return toast.error("Foto inválida.");
    if (f.cover_url && !/^(https:\/\/|\/api\/public\/media\/)/.test(f.cover_url)) return toast.error("Capa inválida.");
    const row = { full_name: f.full_name.trim(), phone, photo_url: f.photo_url || null, active: f.active, bio: f.bio.trim() || null, cover_url: f.cover_url || null, online_booking: f.online_booking, ...(f.slug.trim() ? { slug: f.slug.trim() } : {}) };
    const res = id ? await supabase.from("professionals").update(row).eq("id", id).select("id").single() : await supabase.from("professionals").insert(row).select("id").single();
    if (res.error) return toast.error("Não foi possível salvar.");
    const pid = res.data.id;
    await supabase.from("professional_services").delete().eq("professional_id", pid);
    if (linked.length) await supabase.from("professional_services").insert(linked.map((s) => ({ professional_id: pid, service_id: s })));
    if (!id) {
      await supabase.from("working_hours").insert([1, 2, 3, 4, 5].map((w) => ({ professional_id: pid, weekday: w, start_time: "09:00", end_time: "18:00", break_start: "12:00", break_end: "13:00" })));
      setId(pid);
      toast.success("Profissional criado com jornada padrão. Ajuste na aba Jornada.");
    } else toast.success("Salvo.");
    qc.invalidateQueries({ queryKey: ["professionals"] }); qc.invalidateQueries({ queryKey: ["services"] });
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle className="font-display text-2xl">{f.full_name || "Novo profissional"}</DialogTitle></DialogHeader>
        <Tabs defaultValue="dados">
          <TabsList className="h-auto flex-wrap"><TabsTrigger value="dados">Dados</TabsTrigger><TabsTrigger value="jornada" disabled={!id}>Jornada</TabsTrigger><TabsTrigger value="bloqueios" disabled={!id}>Folgas e bloqueios</TabsTrigger><TabsTrigger value="portfolio" disabled={!id}>Portfólio</TabsTrigger></TabsList>
          <TabsContent value="dados" className="space-y-3">
            <div className="space-y-1"><Label htmlFor="pn">Nome</Label><Input id="pn" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="pp">Telefone (opcional)</Label><Input id="pp" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
            <div className="space-y-1"><Label>Foto do profissional (opcional)</Label>
              {id ? <MediaUpload professionalId={id} kind="avatar" label="Carregar foto" value={f.photo_url} onChange={(url) => setF({ ...f, photo_url: url })} onBusyChange={(b) => setMediaBusy((n) => n + (b ? 1 : -1))} /> : <p className="text-xs text-muted-foreground">Salve o cadastro para carregar a foto.</p>}
            </div>
            <div className="space-y-1"><Label>Capa da página (opcional)</Label>
              {id ? <MediaUpload professionalId={id} kind="cover" label="Carregar capa" value={f.cover_url} onChange={(url) => setF({ ...f, cover_url: url })} onBusyChange={(b) => setMediaBusy((n) => n + (b ? 1 : -1))} /> : <p className="text-xs text-muted-foreground">Salve o cadastro para carregar a capa.</p>}
            </div>
            <div className="space-y-1"><Label htmlFor="pb">Apresentação na página (opcional)</Label><Input id="pb" maxLength={600} value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="ps">Endereço da página: /agendar/…</Label><Input id="ps" value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value })} placeholder="gerado pelo nome" /></div>
            <label className="flex items-center gap-2 text-sm"><Switch checked={f.online_booking} onCheckedChange={(v) => setF({ ...f, online_booking: v })} /> Aceita agendamento online</label>
            <fieldset className="space-y-1"><legend className="text-sm font-medium">Serviços oferecidos</legend>
              {(services.data ?? []).map((s) => (
                <label key={s.id} className="flex items-center gap-2 text-sm"><Checkbox checked={linked.includes(s.id)} onCheckedChange={(v) => setLinked(v ? [...linked, s.id] : linked.filter((x) => x !== s.id))} /> {s.name}</label>
              ))}
            </fieldset>
            <label className="flex items-center gap-2 text-sm"><Switch checked={f.active} onCheckedChange={(v) => setF({ ...f, active: v })} /> Ativo</label>
            <DialogFooter><Button onClick={save} disabled={mediaBusy > 0}>Salvar</Button></DialogFooter>
          </TabsContent>
          <TabsContent value="jornada">{id && <WorkingHours pid={id} />}</TabsContent>
          <TabsContent value="bloqueios">{id && <Blocks pid={id} />}</TabsContent>
          <TabsContent value="portfolio">{id && <PortfolioEditor professionalId={id} />}</TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

function WorkingHours({ pid }: { pid: string }) {
  const qc = useQueryClient();
  const wh = useQuery({ queryKey: ["wh", pid], queryFn: async () => (await supabase.from("working_hours").select("*").eq("professional_id", pid)).data ?? [] });
  const [rows, setRows] = useState<Record<number, { on: boolean; s: string; e: string; bs: string; be: string }> | null>(null);
  const state = rows ?? Object.fromEntries(WEEKDAYS.map((_, i) => {
    const r = wh.data?.find((x) => x.weekday === i);
    return [i, { on: !!r?.active, s: r?.start_time.slice(0, 5) ?? "09:00", e: r?.end_time.slice(0, 5) ?? "18:00", bs: r?.break_start?.slice(0, 5) ?? "", be: r?.break_end?.slice(0, 5) ?? "" }];
  }));
  const set = (i: number, k: string, v: string | boolean) => setRows({ ...state, [i]: { ...state[i], [k]: v } });
  async function save() {
    for (const [i, r] of Object.entries(state)) {
      if (r.on && r.e <= r.s) return toast.error(`${WEEKDAYS[+i]}: término deve ser após o início.`);
      if (r.on && (!!r.bs !== !!r.be || (r.bs && (r.bs < r.s || r.be > r.e || r.be <= r.bs)))) return toast.error(`${WEEKDAYS[+i]}: intervalo inválido.`);
    }
    await supabase.from("working_hours").delete().eq("professional_id", pid);
    const ins = Object.entries(state).filter(([, r]) => r.on).map(([i, r]) => ({ professional_id: pid, weekday: +i, start_time: r.s, end_time: r.e, break_start: r.bs || null, break_end: r.be || null }));
    if (ins.length) { const { error } = await supabase.from("working_hours").insert(ins); if (error) return toast.error("Não foi possível salvar."); }
    toast.success("Jornada salva."); qc.invalidateQueries({ queryKey: ["wh", pid] }); setRows(null);
  }
  return (
    <div className="space-y-2">
      {WEEKDAYS.map((w, i) => (
        <div key={w} className="grid grid-cols-[90px_1fr] items-center gap-2 text-sm">
          <label className="flex items-center gap-2"><Checkbox checked={state[i].on} onCheckedChange={(v) => set(i, "on", !!v)} /> {w.slice(0, 3)}</label>
          <div className="flex flex-wrap items-center gap-1">
            <Input type="time" aria-label={`${w} início`} className="w-24" value={state[i].s} disabled={!state[i].on} onChange={(e) => set(i, "s", e.target.value)} />–
            <Input type="time" aria-label={`${w} fim`} className="w-24" value={state[i].e} disabled={!state[i].on} onChange={(e) => set(i, "e", e.target.value)} />
            <span className="text-xs text-muted-foreground">pausa</span>
            <Input type="time" aria-label={`${w} início da pausa`} className="w-24" value={state[i].bs} disabled={!state[i].on} onChange={(e) => set(i, "bs", e.target.value)} />–
            <Input type="time" aria-label={`${w} fim da pausa`} className="w-24" value={state[i].be} disabled={!state[i].on} onChange={(e) => set(i, "be", e.target.value)} />
          </div>
        </div>
      ))}
      <Button onClick={save}>Salvar jornada</Button>
    </div>
  );
}

function Blocks({ pid }: { pid: string }) {
  const qc = useQueryClient();
  const b = useQuery({ queryKey: ["blocks", pid], queryFn: async () => (await supabase.from("availability_blocks").select("*").eq("professional_id", pid).gte("end_at", new Date().toISOString()).order("start_at")).data ?? [] });
  const [f, setF] = useState({ sd: "", st: "00:00", ed: "", et: "23:59", reason: "" });
  async function add() {
    if (!f.sd || !f.ed) return toast.error("Informe início e fim.");
    const s = zonedToUtc(f.sd, f.st), e = zonedToUtc(f.ed, f.et);
    if (e <= s) return toast.error("O fim deve ser após o início.");
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("availability_blocks").insert({ professional_id: pid, start_at: s.toISOString(), end_at: e.toISOString(), reason: f.reason || null, created_by: u.user?.id });
    if (error) return toast.error("Não foi possível salvar.");
    qc.invalidateQueries({ queryKey: ["blocks", pid] });
  }
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <Input type="date" aria-label="Data inicial" value={f.sd} onChange={(e) => setF({ ...f, sd: e.target.value, ed: f.ed || e.target.value })} />
        <Input type="time" aria-label="Hora inicial" value={f.st} onChange={(e) => setF({ ...f, st: e.target.value })} />
        <Input type="date" aria-label="Data final" value={f.ed} onChange={(e) => setF({ ...f, ed: e.target.value })} />
        <Input type="time" aria-label="Hora final" value={f.et} onChange={(e) => setF({ ...f, et: e.target.value })} />
      </div>
      <Input placeholder="Motivo (férias, folga, pausa…)" aria-label="Motivo" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
      <Button onClick={add}>Adicionar bloqueio</Button>
      <div className="space-y-1">
        {(b.data ?? []).map((x) => (
          <div key={x.id} className="flex items-center justify-between rounded border px-3 py-2 text-sm">
            <span>{fmtDateTime(x.start_at)} → {fmtDateTime(x.end_at)} {x.reason && `· ${x.reason}`}</span>
            <Button size="icon" variant="ghost" aria-label="Remover" onClick={async () => { await supabase.from("availability_blocks").delete().eq("id", x.id); qc.invalidateQueries({ queryKey: ["blocks", pid] }); }}><Trash2 /></Button>
          </div>
        ))}
      </div>
    </div>
  );
}
