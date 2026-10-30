import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useServices } from "@/lib/queries";
import { ProfessionalSelect } from "./pickers";
import { getSlots, suggestAlternatives } from "@/lib/slots";
import { REASON_LABEL } from "@/lib/availability";
import { fmtDate, zonedToUtc, brl } from "@/lib/tz";
import { normalizePhone } from "@/lib/phone";
import { useMe } from "@/hooks/use-me";

export interface NewApptPreset { date: string; time?: string; professionalId?: string }

export function AppointmentDialog({ open, onOpenChange, preset, lockProfessional }: { open: boolean; onOpenChange: (v: boolean) => void; preset: NewApptPreset; lockProfessional?: string | null }) {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const services = useServices();
  const [serviceId, setServiceId] = useState("");
  const [proId, setProId] = useState(preset.professionalId ?? lockProfessional ?? "");
  const [date, setDate] = useState(preset.date);
  const [time, setTime] = useState(preset.time ?? "");
  const [customerQ, setCustomerQ] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [newCust, setNewCust] = useState({ name: "", phone: "" });
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [alts, setAlts] = useState<{ reason: string; list: { date: string; time: string }[] } | null>(null);

  useEffect(() => {
    if (open) { setDate(preset.date); setTime(preset.time ?? ""); setProId(preset.professionalId ?? lockProfessional ?? ""); setAlts(null); }
  }, [open, preset.date, preset.time, preset.professionalId, lockProfessional]);

  const customers = useQuery({
    queryKey: ["customer-search", customerQ],
    enabled: open && customerQ.length >= 2,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("search_booking_customers", { _query: customerQ.replace(/[%,]/g, "") });
      if (error) throw error;
      return data ?? [];
    },
  });

  const slots = useQuery({
    queryKey: ["slots", proId, serviceId, date],
    enabled: open && !!proId && !!serviceId && !!date,
    queryFn: () => getSlots(supabase, { professionalId: proId, serviceId, date }),
  });

  async function submit() {
    if (!serviceId || !proId || !date || !time) return toast.error("Preencha serviço, profissional, data e horário.");
    setBusy(true);
    try {
      let cid = customerId;
      if (!cid) {
        if (!me?.isAdmin) throw new Error("Selecione um cliente da sua agenda. Novos clientes são cadastrados pelo administrador.");
        const phone = normalizePhone(newCust.phone);
        if (newCust.name.trim().length < 2 || !phone) throw new Error("Selecione um cliente ou informe nome e telefone válidos.");
        const existing = await supabase.from("customers").select("id").eq("phone_e164", phone).maybeSingle();
        if (existing.error) throw existing.error;
        if (existing.data) cid = existing.data.id;
        else {
          const ins = await supabase.from("customers").insert({ full_name: newCust.name.trim(), phone_e164: phone }).select("id").single();
          if (ins.error) throw new Error("Não foi possível cadastrar o cliente.");
          cid = ins.data.id;
        }
      }
      const start = zonedToUtc(date, time).toISOString();
      const { data, error } = await supabase.rpc("book_appointment", {
        _customer: cid, _professional: proId, _service: serviceId, _start: start, _source: "admin", _internal_notes: notes || undefined,
      });
      if (error) throw new Error("Erro ao reservar o horário.");
      const res = data as { ok: boolean; reason?: string };
      if (!res.ok) {
        const list = await suggestAlternatives(supabase, { professionalId: proId, serviceId, date });
        setAlts({ reason: REASON_LABEL[res.reason ?? ""] ?? "Horário indisponível.", list });
        return;
      }
      toast.success("Agendamento criado.");
      qc.invalidateQueries({ queryKey: ["appointments"] });
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro inesperado.");
    } finally { setBusy(false); }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle className="font-display text-2xl">Novo agendamento</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="cq">Cliente</Label>
            {customerId ? (
              <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
                {customers.data?.find((c) => c.id === customerId)?.full_name ?? "Cliente selecionado"}
                <Button variant="ghost" size="sm" onClick={() => setCustomerId("")}>Trocar</Button>
              </div>
            ) : (
              <>
                <Input id="cq" placeholder="Buscar por nome ou telefone" value={customerQ} onChange={(e) => setCustomerQ(e.target.value)} />
                {(customers.data ?? []).map((c) => (
                  <button key={c.id} type="button" onClick={() => setCustomerId(c.id)} className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-muted">{c.full_name} · {c.phone_e164}</button>
                ))}
                {me?.isAdmin && <div className="grid grid-cols-2 gap-2 pt-1">
                  <Input aria-label="Nome do novo cliente" placeholder="Ou novo: nome" value={newCust.name} onChange={(e) => setNewCust({ ...newCust, name: e.target.value })} />
                  <Input aria-label="Telefone do novo cliente" placeholder="(11) 91234-5678" value={newCust.phone} onChange={(e) => setNewCust({ ...newCust, phone: e.target.value })} />
                </div>}
              </>
            )}
          </div>
          <div className="space-y-2">
            <Label>Serviço</Label>
            <Select value={serviceId} onValueChange={setServiceId}>
              <SelectTrigger aria-label="Serviço"><SelectValue placeholder="Selecione" /></SelectTrigger>
              <SelectContent>{(services.data ?? []).filter((s) => s.active).map((s) => <SelectItem key={s.id} value={s.id}>{s.name} · {s.duration_minutes} min · {brl(s.price_cents)}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          {!lockProfessional && (
            <div className="space-y-2"><Label>Profissional</Label><ProfessionalSelect value={proId} onChange={setProId} serviceId={serviceId || undefined} /></div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-2"><Label htmlFor="d">Data</Label><Input id="d" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="t">Horário</Label><Input id="t" type="time" step={300} value={time} onChange={(e) => setTime(e.target.value)} /></div>
          </div>
          {slots.data && (
            <div>
              <div className="mb-1 text-xs text-muted-foreground">Horários livres em {fmtDate(zonedToUtc(date, "12:00"))}</div>
              {slots.data.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum horário livre.</p> : (
                <div className="flex flex-wrap gap-1">{slots.data.map((t) => (
                  <Button key={t} type="button" size="sm" variant={t === time ? "default" : "outline"} onClick={() => setTime(t)}>{t}</Button>
                ))}</div>
              )}
            </div>
          )}
          <div className="space-y-2"><Label htmlFor="n">Observação operacional</Label><Textarea id="n" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
          {alts && (
            <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
              <p className="font-medium">{alts.reason}</p>
              {alts.list.length > 0 && <p className="mt-1 text-muted-foreground">Alternativas:</p>}
              <div className="mt-1 flex flex-wrap gap-1">{alts.list.map((a) => (
                <Button key={a.date + a.time} size="sm" variant="outline" onClick={() => { setDate(a.date); setTime(a.time); setAlts(null); }}>
                  {fmtDate(zonedToUtc(a.date, "12:00")).slice(0, 5)} {a.time}
                </Button>
              ))}</div>
            </div>
          )}
        </div>
        <DialogFooter><Button onClick={submit} disabled={busy}>{busy ? "Reservando…" : "Confirmar agendamento"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
