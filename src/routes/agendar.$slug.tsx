import { useState } from "react";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Clock, ChevronLeft, Check } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getPublicPage, type PublicService } from "@/lib/public-booking.functions";
import { REASON_LABEL } from "@/lib/availability";
import { addDaysIso, todayIso, zonedToUtc, brl, fmtDateTime } from "@/lib/tz";
import { normalizePhone } from "@/lib/phone";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { PortfolioGallery } from "@/components/portfolio-gallery";

export const Route = createFileRoute("/agendar/$slug")({
  loader: async ({ params }) => {
    const page = await getPublicPage({ data: { slug: params.slug } });
    if (!page) throw notFound();
    return page;
  },
  head: ({ loaderData }) => {
    const name = loaderData?.professional.name;
    const title = name ? `Agende com ${name}` : "Agendamento indisponível";
    const desc = name ? `Escolha o serviço, o dia e o horário para agendar com ${name}.` : "Esta página de agendamento não está disponível.";
    const raw = loaderData?.professional.cover_url ?? loaderData?.professional.photo_url;
    const img = raw?.startsWith("/") ? `https://hair-beauty.lovable.app${raw}` : raw;
    return {
      meta: [
        { title }, { name: "description", content: desc },
        { property: "og:title", content: title }, { property: "og:description", content: desc },
        { property: "og:type", content: "website" }, { name: "twitter:card", content: img ? "summary_large_image" : "summary" },
        ...(img?.startsWith("https://") ? [{ property: "og:image", content: img }, { name: "twitter:image", content: img }] : []),
        ...(name ? [] : [{ name: "robots", content: "noindex" }]),
      ],
    };
  },
  notFoundComponent: () => (
    <main className="mx-auto max-w-lg px-5 py-20 text-center">
      <h1 className="font-display text-3xl">Página não encontrada</h1>
      <p className="mt-2 text-muted-foreground">Esta profissional não está recebendo agendamentos online.</p>
      <Link to="/agendar" className="mt-6 inline-block underline">Ver profissionais</Link>
    </main>
  ),
  component: BookingPage,
});

const dur = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : `${m}m`);
const WD = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MSG: Record<string, string> = {
  ...REASON_LABEL,
  conflito: "Esse horário acabou de ser reservado. Escolha outro.",
  nome_invalido: "Informe seu nome.", telefone_invalido: "Telefone inválido.",
  limite_cliente: "Você já tem 3 horários reservados. Fale com o salão para agendar mais.",
};

function BookingPage() {
  const page = Route.useLoaderData();
  const { slug } = Route.useParams();
  const p = page.professional;
  const [svc, setSvc] = useState<PublicService | null>(null);
  const [date, setDate] = useState(addDaysIso(todayIso(), 0));
  const [time, setTime] = useState("");
  const [form, setForm] = useState({ name: "", phone: "", notes: "", ok: false });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const days = Array.from({ length: Math.min(30, page.business?.max_days_ahead ?? 30) }, (_, i) => addDaysIso(todayIso(), i));

  const slots = useQuery({
    queryKey: ["public-slots", slug, svc?.id, date],
    enabled: !!svc,
    queryFn: async () => {
      if (!svc) return [];
      const { data, error } = await supabase.rpc("public_available_slots", { _slug: slug, _service: svc.id, _date: date });
      if (error) throw error;
      return data ?? [];
    },
  });

  async function book() {
    if (!svc || !time) return;
    setErr("");
    const phone = normalizePhone(form.phone);
    if (form.name.trim().length < 2) return setErr("Informe seu nome.");
    if (!phone) return setErr("Informe um celular válido com DDD.");
    if (!form.ok) return setErr("Aceite a política de privacidade para continuar.");
    setBusy(true);
    const { data, error } = await supabase.rpc("public_book", {
      _slug: slug, _service: svc.id, _start: zonedToUtc(date, time).toISOString(), _name: form.name.trim(), _phone: phone, _notes: form.notes.trim() || undefined,
    });
    setBusy(false);
    const res = data as { ok: boolean; reason?: string; start_at?: string } | null;
    if (error || !res) return setErr("Não foi possível reservar. Tente novamente.");
    if (!res.ok) { setErr(MSG[res.reason ?? ""] ?? "Horário indisponível."); setTime(""); slots.refetch(); return; }
    if (res.start_at) setDone(res.start_at);
  }

  return (
    <main className="mx-auto min-h-screen max-w-lg bg-background pb-16">
      <header className="relative">
        <div className="h-44 w-full overflow-hidden bg-foreground">
          {p.cover_url && <img src={p.cover_url} alt="" className="h-full w-full object-cover opacity-80" />}
        </div>
        <div className="-mt-10 px-5">
          <span className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border-4 border-background bg-primary text-3xl text-primary-foreground">
            {p.photo_url ? <img src={p.photo_url} alt={p.name} className="h-full w-full object-cover" /> : p.name[0]}
          </span>
          <div className="pt-3"><h1 className="font-display text-3xl leading-tight">{p.name}</h1>
            {page.business?.name && <p className="text-sm text-muted-foreground">{page.business.name}</p>}</div>
        </div>
        {p.bio && <p className="px-5 pt-3 text-sm text-muted-foreground">{p.bio}</p>}
        {page.business?.address && <p className="px-5 pt-1 text-xs text-muted-foreground">{page.business.address}</p>}
      </header>

      {done ? (
        <section className="mx-5 mt-8 rounded-2xl border bg-card p-6 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check /></span>
          <h2 className="mt-4 font-display text-2xl">Pedido de horário enviado!</h2>
          <p className="mt-2 text-sm">{svc?.name} com {p.name}<br /><strong>{fmtDateTime(done)}</strong></p>
          <p className="mt-3 text-sm text-muted-foreground">O salão vai confirmar seu horário pelo WhatsApp.</p>
          <Button className="mt-5" variant="outline" onClick={() => { setDone(null); setSvc(null); setTime(""); }}>Agendar outro serviço</Button>
        </section>
      ) : !svc ? (
        <section className="mt-6 px-5">
          <h2 className="text-lg font-semibold">Escolha o serviço</h2>
          <ul className="mt-3 divide-y rounded-xl border bg-card">
            {page.services.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => { setSvc(s); setTime(""); setErr(""); }} className="flex w-full items-start justify-between gap-3 p-4 text-left hover:bg-muted">
                  <span><span className="block font-medium">{s.name}</span>
                    {s.description && <span className="block text-xs text-muted-foreground">{s.description}</span>}
                    <span className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><Clock className="h-3 w-3" />{dur(s.duration_minutes)}</span></span>
                  <span className="shrink-0 font-semibold text-primary">{brl(s.price_cents)}</span>
                </button>
              </li>
            ))}
            {page.services.length === 0 && <li className="p-4 text-sm text-muted-foreground">Nenhum serviço disponível online.</li>}
          </ul>
        </section>
      ) : (
        <section className="mt-6 space-y-6 px-5">
          <div className="flex items-center justify-between rounded-xl border bg-card p-4">
            <div><div className="font-medium">{svc.name}</div><div className="text-xs text-muted-foreground">{dur(svc.duration_minutes)} · {brl(svc.price_cents)}</div></div>
            <Button variant="ghost" size="sm" onClick={() => setSvc(null)}><ChevronLeft className="h-4 w-4" /> Trocar</Button>
          </div>

          <div>
            <h2 className="text-lg font-semibold">Escolha o dia</h2>
            <div className="-mx-5 mt-3 flex gap-2 overflow-x-auto px-5 pb-2">
              {days.map((d) => {
                const dt = new Date(`${d}T12:00:00Z`);
                return (
                  <button key={d} type="button" onClick={() => { setDate(d); setTime(""); }}
                    className={`flex w-14 shrink-0 flex-col items-center rounded-xl border py-2 text-sm ${d === date ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}>
                    <span className="text-xs uppercase opacity-80">{WD[dt.getUTCDay()]}</span>
                    <span className="text-lg font-semibold">{dt.getUTCDate()}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <h2 className="text-lg font-semibold">Escolha o horário</h2>
            {slots.isLoading ? <p className="mt-2 text-sm text-muted-foreground">Carregando horários…</p>
              : (slots.data ?? []).length === 0 ? <p className="mt-2 text-sm text-muted-foreground">Sem horários livres neste dia. Tente outro dia.</p>
              : <div className="mt-3 grid grid-cols-4 gap-2">{(slots.data ?? []).map((t) => (
                  <Button key={t} type="button" variant={t === time ? "default" : "outline"} onClick={() => { setTime(t); setErr(""); }}>{t}</Button>
                ))}</div>}
          </div>

          {time && (
            <div className="space-y-3 rounded-xl border bg-card p-4">
              <h2 className="text-lg font-semibold">Seus dados</h2>
              <div className="space-y-1"><Label htmlFor="nm">Nome</Label><Input id="nm" maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor="ph">Celular (WhatsApp)</Label><Input id="ph" inputMode="tel" placeholder="(11) 91234-5678" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor="ob">Observação (opcional)</Label><Textarea id="ob" maxLength={500} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
              <label className="flex items-start gap-2 text-sm"><Checkbox checked={form.ok} onCheckedChange={(v) => setForm({ ...form, ok: v === true })} className="mt-0.5" />
                <span>Concordo com a <Link to="/privacidade" className="underline">política de privacidade</Link>.</span></label>
            </div>
          )}
          {err && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">{err}</p>}
          {time && <Button className="w-full" size="lg" disabled={busy} onClick={book}>{busy ? "Reservando…" : `Agendar ${date.split("-").reverse().slice(0, 2).join("/")} às ${time}`}</Button>}
        </section>
      )}
      {!svc && !done && <PortfolioGallery items={page.portfolio ?? []} name={p.name} slug={p.slug} />}
    </main>
  );
}
