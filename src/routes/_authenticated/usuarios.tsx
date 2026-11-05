import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { PageHeader, AdminOnly } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createStaffUser, listStaff, updateStaffUser } from "@/lib/admin.functions";
import { useProfessionals } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/usuarios")({
  head: () => ({ meta: [{ title: "Usuários — AgendaPro" }, { name: "description", content: "Acesso da equipe e permissões." }, { property: "og:title", content: "Usuários — AgendaPro" }, { property: "og:description", content: "Acesso da equipe e permissões." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => <AdminOnly><Usuarios /></AdminOnly>,
});

function Usuarios() {
  const list = useServerFn(listStaff);
  const update = useServerFn(updateStaffUser);
  const qc = useQueryClient();
  const pros = useProfessionals();
  const users = useQuery({ queryKey: ["staff"], queryFn: () => list() });
  const [open, setOpen] = useState(false);

  async function change(u: NonNullable<typeof users.data>[number], patch: Partial<{ active: boolean; role: "admin" | "professional"; professional_id: string | null }>) {
    try {
      await update({ data: { id: u.id, active: patch.active ?? u.active, role: patch.role ?? (u.role ?? "professional"), professional_id: patch.professional_id !== undefined ? patch.professional_id : u.professional_id } });
      toast.success("Atualizado."); qc.invalidateQueries({ queryKey: ["staff"] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erro."); }
  }

  return (
    <div>
      <PageHeader title="Usuários" subtitle="Somente o administrador cria contas. Não há cadastro público."><Button onClick={() => setOpen(true)}><Plus /> Novo usuário</Button></PageHeader>
      <div className="rounded-md border bg-card">
        <Table>
          <TableHeader><TableRow><TableHead>Nome</TableHead><TableHead>E-mail</TableHead><TableHead>Perfil</TableHead><TableHead>Profissional vinculado</TableHead><TableHead>Ativo</TableHead></TableRow></TableHeader>
          <TableBody>{(users.data ?? []).map((u) => (
            <TableRow key={u.id}>
              <TableCell>{u.full_name}</TableCell><TableCell>{u.email}</TableCell>
              <TableCell>
                <Select value={u.role ?? "none"} onValueChange={(v) => change(u, { role: v as "admin" | "professional" })}>
                  <SelectTrigger className="w-40" aria-label="Perfil"><SelectValue placeholder="Sem acesso" /></SelectTrigger>
                  <SelectContent><SelectItem value="admin">Administrador</SelectItem><SelectItem value="professional">Profissional</SelectItem></SelectContent>
                </Select>
              </TableCell>
              <TableCell>
                <Select value={u.professional_id ?? "none"} onValueChange={(v) => change(u, { professional_id: v === "none" ? null : v })}>
                  <SelectTrigger className="w-44" aria-label="Profissional"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="none">Nenhum</SelectItem>{(pros.data ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.full_name}</SelectItem>)}</SelectContent>
                </Select>
              </TableCell>
              <TableCell><Switch checked={u.active} onCheckedChange={(v) => change(u, { active: v })} aria-label="Ativo" /></TableCell>
            </TableRow>
          ))}</TableBody>
        </Table>
      </div>
      {open && <NewUser onClose={() => setOpen(false)} />}
    </div>
  );
}

function NewUser({ onClose }: { onClose: () => void }) {
  const create = useServerFn(createStaffUser);
  const qc = useQueryClient();
  const pros = useProfessionals();
  const [f, setF] = useState({ full_name: "", email: "", password: "", role: "professional" as "admin" | "professional", professional_id: "" });
  async function save() {
    if (f.password.length < 8) return toast.error("Senha com ao menos 8 caracteres.");
    try {
      await create({ data: { ...f, professional_id: f.professional_id || null } });
      toast.success("Usuário criado. Compartilhe a senha inicial com segurança."); qc.invalidateQueries({ queryKey: ["staff"] }); onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erro."); }
  }
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle className="font-display text-2xl">Novo usuário</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1"><Label htmlFor="un">Nome</Label><Input id="un" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="ue">E-mail</Label><Input id="ue" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="up">Senha inicial</Label><Input id="up" type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></div>
          <Select value={f.role} onValueChange={(v) => setF({ ...f, role: v as "admin" | "professional" })}>
            <SelectTrigger aria-label="Perfil"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="professional">Profissional</SelectItem><SelectItem value="admin">Administrador</SelectItem></SelectContent>
          </Select>
          <Select value={f.professional_id || "none"} onValueChange={(v) => setF({ ...f, professional_id: v === "none" ? "" : v })}>
            <SelectTrigger aria-label="Profissional vinculado"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="none">Sem vínculo</SelectItem>{(pros.data ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.full_name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <DialogFooter><Button onClick={save}>Criar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
