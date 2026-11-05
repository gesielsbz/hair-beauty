import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Send } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, AdminOnly } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { simulateWhatsApp, whatsappStatus, runRemindersNow } from "@/lib/admin.functions";
import { useSettings } from "@/lib/queries";
import { fmtDateTime } from "@/lib/tz";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/whatsapp")({
  head: () => ({ meta: [{ title: "WhatsApp — AgendaPro" }, { name: "description", content: "Atendimento automático e modo de teste." }, { property: "og:title", content: "WhatsApp — AgendaPro" }, { property: "og:description", content: "Atendimento automático e modo de teste." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => <AdminOnly><WhatsApp /></AdminOnly>,
});

function WhatsApp() {
  const status = useServerFn(whatsappStatus);
  const sim = useServerFn(simulateWhatsApp);
  const reminders = useServerFn(runRemindersNow);
  const settings = useSettings();
  const qc = useQueryClient();
  const st = useQuery({ queryKey: ["wa-status"], queryFn: () => status() });
  const msgs = useQuery({ queryKey: ["wa-msgs"], queryFn: async () => (await supabase.from("whatsapp_messages").select("id,direction,content_summary,delivery_status,is_test,created_at,error_code").order("created_at", { ascending: false }).limit(30)).data ?? [] });
  const [phone, setPhone] = useState("(11) 90000-0000");
  const [text, setText] = useState("oi");
  const [chat, setChat] = useState<{ from: "me" | "bot"; t: string }[]>([]);
  const ns = (settings.data?.notification_settings ?? {}) as Record<string, unknown>;
  const testMode = ns.test_mode !== false;

  async function send() {
    if (!text.trim()) return;
    setChat((c) => [...c, { from: "me", t: text }]);
    const t = text; setText("");
    try {
      const r = await sim({ data: { phone, text: t } });
      setChat((c) => [...c, ...r.replies.map((x) => ({ from: "bot" as const, t: x }))]);
      qc.invalidateQueries({ queryKey: ["wa-msgs"] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erro."); }
  }
  async function toggleTest(v: boolean) {
    if (!v && !st.data?.connected) return toast.error("Conecte o WhatsApp Business antes de sair do modo de teste.");
    await supabase.from("business_settings").update({ notification_settings: { ...ns, test_mode: v } as never }).eq("id", settings.data!.id);
    qc.invalidateQueries({ queryKey: ["settings"] });
  }

  return (
    <div className="space-y-4">
      <PageHeader title="WhatsApp" subtitle="API oficial da Meta (WhatsApp Business Platform).">
        <Button variant="outline" onClick={async () => { const r = await reminders(); toast.success(`Lembretes: ${r.sent} enviados, ${r.skipped} ignorados, ${r.failed} com falha.`); }}>Processar lembretes agora</Button>
      </PageHeader>
      <div className="grid gap-4 md:grid-cols-2">
        <Card><CardHeader><CardTitle className="font-display text-2xl">Conexão</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div>Número WhatsApp Business: {st.data?.connected ? <Badge>Conectado</Badge> : <Badge variant="outline">Não conectado</Badge>}</div>
            <label className="flex items-center gap-2"><Switch checked={testMode} onCheckedChange={toggleTest} /> Modo de teste {testMode && <Badge variant="secondary">ATIVO — nada é enviado à Meta</Badge>}</label>
            <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
              <li>Conecte seu número WhatsApp Business (peça ao assistente do Lovable para conectar).</li>
              <li>Em Conectores → WhatsApp → Mensagens recebidas, selecione este projeto.</li>
              <li>Crie e aprove na Meta o template <code>lembrete_agendamento</code> com 4 variáveis (nome, serviço, data, hora).</li>
              <li>Desative o modo de teste e faça um agendamento real controlado.</li>
            </ol>
          </CardContent></Card>
        <Card><CardHeader><CardTitle className="font-display text-2xl">Simulador <Badge variant="secondary">Modo de teste</Badge></CardTitle></CardHeader>
          <CardContent className="space-y-2">
            <Input aria-label="Telefone simulado" value={phone} onChange={(e) => setPhone(e.target.value)} />
            <div className="h-72 space-y-2 overflow-y-auto rounded-md bg-muted p-3" aria-live="polite">
              {chat.map((m, i) => <div key={i} className={cn("max-w-[85%] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm", m.from === "me" ? "ml-auto bg-primary text-primary-foreground" : "bg-card")}>{m.t}</div>)}
              {chat.length === 0 && <p className="text-sm text-muted-foreground">Envie “oi” para iniciar. Usa a agenda real; agendamentos criados aqui são reais.</p>}
            </div>
            <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex gap-2">
              <Input aria-label="Mensagem" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} />
              <Button type="submit" size="icon" aria-label="Enviar"><Send /></Button>
            </form>
          </CardContent></Card>
      </div>
      <Card><CardHeader><CardTitle className="font-display text-2xl">Últimas mensagens</CardTitle></CardHeader>
        <CardContent className="space-y-1 text-sm">
          {(msgs.data ?? []).map((m) => (
            <div key={m.id} className="flex justify-between gap-2 border-b py-1">
              <span className="truncate">{m.direction === "inbound" ? "←" : "→"} {m.content_summary}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{m.is_test && "teste · "}{m.delivery_status}{m.error_code && ` (${m.error_code})`} · {fmtDateTime(m.created_at)}</span>
            </div>
          ))}
        </CardContent></Card>
    </div>
  );
}
