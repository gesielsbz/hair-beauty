import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, AdminOnly } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatPhone, normalizePhone } from "@/lib/phone";
import { fmtDate, fmtDateTime } from "@/lib/tz";
import { STATUS_LABEL } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/clientes")({
  head: () => ({ meta: [{ title: "Clientes — AgendaPro" }, { name: "description", content: "Cadastro e histórico de clientes." }, { property: "og:title", content: "Clientes — AgendaPro" }, { property: "og:description", content: "Cadastro e histórico de clientes." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => <AdminOnly><Clientes /></AdminOnly>,
});

type Cust = { id?: string; full_name: string; phone_e164: string; email: string | null; notes: string | null; active: boolean; marketing_consent: boolean };

function Clientes() {
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<Cust | null>(null);
  const [hist, setHist] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ["customers", q],
    queryFn: async () => {
      let query = supabase.from("customers").select("*, appointments(start_at, status)").order("full_name").limit(200);
      const s = q.replace(/[%,]/g, "").trim();
      if (s) { const d = s.replace(/\D/g, ""); query = query.or(d.length >= 3 ? `full_name.ilike.%${s}%,phone_e164.ilike.%${d}%` : `full_name.ilike.%${s}%`); }
      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
  });
  return (
    <div>
      <PageHeader title="Clientes" subtitle="Telefones normalizados no formato internacional, sem duplicidade.">
        <Button onClick={() => setEdit({ full_name: "", phone_e164: "", email: null, notes: null, active: true, marketing_consent: false })}><Plus /> Novo cliente</Button>
      </PageHeader>
      <Input placeholder="Pesquisar por nome ou telefone" aria-label="Pesquisar" value={q} onChange={(e) => setQ(e.target.value)} className="mb-4 max-w-sm" />
      <div className="rounded-md border bg-card">
        <Table>
          <TableHeader><TableRow><TableHead>Nome</TableHead><TableHead>Telefone</TableHead><TableHead className="hidden md:table-cell">1º atendimento</TableHead><TableHead className="hidden md:table-cell">Último</TableHead><TableHead>Situação</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {(list.data ?? []).map((c) => {
              const done = c.appointments.filter((a) => a.status === "completed").map((a) => a.start_at).sort();
              return (
                <TableRow key={c.id}>
                  <TableCell className="font-medium">{c.full_name}</TableCell>
                  <TableCell>{formatPhone(c.phone_e164)}</TableCell>
                  <TableCell className="hidden md:table-cell">{done[0] ? fmtDate(done[0]) : "—"}</TableCell>
                  <TableCell className="hidden md:table-cell">{done.at(-1) ? fmtDate(done.at(-1)!) : "—"}</TableCell>
                  <TableCell>{c.active ? <Badge variant="secondary">Ativo</Badge> : <Badge variant="outline">Inativo</Badge>}</TableCell>
                  <TableCell className="space-x-1 text-right">
                    <Button size="sm" variant="ghost" onClick={() => setHist(c.id)}>Histórico</Button>
                    <Button size="sm" variant="outline" onClick={() => setEdit(c)}>Editar</Button>
                  </TableCell>
                </TableRow>
              );
            })}
            {list.data?.length === 0 && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground">Nenhum cliente encontrado.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
      {edit && <CustomerForm c={edit} onClose={() => setEdit(null)} />}
      {hist && <History id={hist} onClose={() => setHist(null)} />}
    </div>
  );
}

function CustomerForm({ c, onClose }: { c: Cust; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ ...c, phone_e164: c.phone_e164 ? formatPhone(c.phone_e164) : "" });
  async function save() {
    const phone = normalizePhone(f.phone_e164);
    if (f.full_name.trim().length < 2) return toast.error("Informe o nome completo.");
    if (!phone) return toast.error("Telefone inválido. Use DDD + número.");
    if (f.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)) return toast.error("E-mail inválido.");
    const row = { full_name: f.full_name.trim(), phone_e164: phone, email: f.email || null, notes: f.notes || null, active: f.active, marketing_consent: f.marketing_consent, consent_at: f.marketing_consent && !c.marketing_consent ? new Date().toISOString() : undefined };
    const { error } = c.id ? await supabase.from("customers").update(row).eq("id", c.id) : await supabase.from("customers").insert(row);
    if (error) return toast.error(error.code === "23505" ? "Já existe um cliente com este telefone." : "Não foi possível salvar.");
    toast.success("Cliente salvo.");
    qc.invalidateQueries({ queryKey: ["customers"] });
    onClose();
  }
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle className="font-display text-2xl">{c.id ? "Editar cliente" : "Novo cliente"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1"><Label htmlFor="cn">Nome completo</Label><Input id="cn" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="cp">Telefone (WhatsApp)</Label><Input id="cp" value={f.phone_e164} onChange={(e) => setF({ ...f, phone_e164: e.target.value })} placeholder="(11) 91234-5678" /></div>
          <div className="space-y-1"><Label htmlFor="ce">E-mail (opcional)</Label><Input id="ce" type="email" value={f.email ?? ""} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="co">Observações operacionais</Label><Textarea id="co" maxLength={500} value={f.notes ?? ""} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
          <label className="flex items-center gap-2 text-sm"><Switch checked={f.marketing_consent} onCheckedChange={(v) => setF({ ...f, marketing_consent: v })} /> Aceita receber comunicações promocionais</label>
          <label className="flex items-center gap-2 text-sm"><Switch checked={f.active} onCheckedChange={(v) => setF({ ...f, active: v })} /> Cadastro ativo</label>
        </div>
        <DialogFooter><Button onClick={save}>Salvar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function History({ id, onClose }: { id: string; onClose: () => void }) {
  const h = useQuery({
    queryKey: ["history", id],
    queryFn: async () => (await supabase.from("appointments").select("id,start_at,status,services(name),professionals(full_name)").eq("customer_id", id).order("start_at", { ascending: false })).data ?? [],
  });
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle className="font-display text-2xl">Histórico</DialogTitle></DialogHeader>
        <div className="max-h-96 space-y-1 overflow-y-auto">
          {(h.data ?? []).map((a) => (
            <div key={a.id} className={`status-${a.status} rounded px-3 py-2 text-sm`}>
              {fmtDateTime(a.start_at)} · {a.services?.name} · {a.professionals?.full_name} · {STATUS_LABEL[a.status]}
            </div>
          ))}
          {h.data?.length === 0 && <p className="text-muted-foreground">Sem agendamentos.</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
