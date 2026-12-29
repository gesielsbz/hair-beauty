import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { getSlots, suggestAlternatives } from "@/lib/slots";
import { REASON_LABEL } from "@/lib/availability";
import { brl, fmtDate, fmtTime, parseBrDate, zonedToUtc } from "@/lib/tz";
import { sendWhatsApp } from "./send.server";
import { menuText, parseChoice, isMenuWord } from "./menu";

type Admin = SupabaseClient<Database>;
type Ctx = Record<string, unknown>;
const EXPIRES_MIN = 30;

export async function handleInbound(sb: Admin, args: { phone: string; text: string; providerMessageId: string | null; profileName?: string; test: boolean; provider?: "meta" | "connect" }) {
  const text = args.text.trim().slice(0, 500);
  // idempotency on inbound message id
  if (args.providerMessageId) {
    const dup = await sb.from("whatsapp_messages").select("id").eq("provider_message_id", args.providerMessageId).maybeSingle();
    if (dup.data) return { replies: [] as string[], duplicate: true };
  }
  const settings = (await sb.from("business_settings").select("*").limit(1).single()).data!;

  let customer = (await sb.from("customers").select("id, full_name").eq("phone_e164", args.phone).maybeSingle()).data;
  let conv = (await sb.from("whatsapp_conversations").select("*").eq("phone_e164", args.phone).maybeSingle()).data;
  const now = new Date();
  if (!conv) {
    const ins = await sb.from("whatsapp_conversations").insert({ phone_e164: args.phone, customer_id: customer?.id ?? null, is_test: args.test }).select("*").single();
    if (ins.error) throw ins.error;
    conv = ins.data;
  }
  const expired = conv.expires_at && new Date(conv.expires_at) < now;
  let state = expired ? "menu" : conv.state;
  let ctx: Ctx = expired ? {} : (conv.context as Ctx) ?? {};

  const msgIns = await sb.from("whatsapp_messages").insert({
    conversation_id: conv.id, provider_message_id: args.providerMessageId, direction: "inbound", message_type: "text",
    content_summary: text.slice(0, 200), delivery_status: "received", is_test: args.test,
  });
  if (msgIns.error && msgIns.error.code === "23505") return { replies: [], duplicate: true };
  if (msgIns.error) throw msgIns.error;

  const replies: string[] = [];
  const say = (t: string) => replies.push(t);
  const go = (s: string, c: Ctx = ctx) => { state = s; ctx = c; };

  const ensureCustomer = async () => {
    if (customer) return customer;
    const name = (ctx.name as string) || args.profileName || "Cliente WhatsApp";
    const ins = await sb.from("customers").insert({ full_name: name.slice(0, 120), phone_e164: args.phone }).select("id, full_name").single();
    customer = ins.data!;
    await sb.from("whatsapp_conversations").update({ customer_id: customer.id }).eq("id", conv!.id);
    return customer;
  };

  const servicesList = async () => (await sb.from("services").select("id,name,duration_minutes,price_cents").eq("active", true).order("name")).data ?? [];
  const upcoming = async () => customer ? ((await sb.from("appointments").select("id,start_at,status,service_id,professional_id,services(name),professionals(full_name)")
    .eq("customer_id", customer.id).in("status", ["pending", "confirmed"]).gte("start_at", now.toISOString()).order("start_at").limit(5)).data ?? []) : [];
  const minCancelH = Number((settings.booking_rules as Ctx).min_cancel_hours ?? 0);

  if (isMenuWord(text) || state === "menu" && !parseChoice(text, 6)) {
    say(menuText(settings.business_name));
    go("menu_wait", {});
  } else if (state === "menu" || state === "menu_wait") {
    const c = parseChoice(text, 6);
    if (c === 1) {
      const svcs = await servicesList();
      if (!svcs.length) { say("No momento não há serviços disponíveis para agendamento."); go("menu", {}); }
      else { say("Qual serviço você deseja?\n" + svcs.map((s, i) => `${i + 1}. ${s.name} (${s.duration_minutes} min)`).join("\n")); go("book_service", { services: svcs.map((s) => s.id) }); }
    } else if (c === 2) {
      const list = await upcoming();
      say(list.length ? "Seus próximos agendamentos:\n" + list.map((a) => `• ${fmtDate(a.start_at)} ${fmtTime(a.start_at)} – ${a.services?.name} com ${a.professionals?.full_name}`).join("\n") : "Você não tem agendamentos futuros.");
      say("Digite *menu* para voltar.");
      go("menu", {});
    } else if (c === 3 || c === 4) {
      const list = await upcoming();
      if (!list.length) { say("Você não tem agendamentos futuros."); go("menu", {}); }
      else {
        say(`Qual agendamento deseja ${c === 3 ? "reagendar" : "cancelar"}?\n` + list.map((a, i) => `${i + 1}. ${fmtDate(a.start_at)} ${fmtTime(a.start_at)} – ${a.services?.name}`).join("\n"));
        go(c === 3 ? "resched_pick" : "cancel_pick", { appts: list.map((a) => a.id) });
      }
    } else if (c === 5) {
      const svcs = await servicesList();
      say("Serviços e preços:\n" + svcs.map((s) => `• ${s.name} – ${s.duration_minutes} min – ${brl(s.price_cents)}`).join("\n"));
      say("Digite *menu* para voltar.");
      go("menu", {});
    } else if (c === 6) {
      say("Certo! Um atendente vai responder assim que possível. Digite *menu* para voltar ao atendimento automático.");
      go("human", {});
    }
  } else if (state === "human") {
    // stay silent; staff will answer
  } else if (state === "book_service") {
    const ids = ctx.services as string[];
    const c = parseChoice(text, ids.length);
    if (!c) say("Responda com o número do serviço.");
    else {
      const sid = ids[c - 1];
      const pros = (await sb.from("professional_services").select("professionals(id, full_name, active)").eq("service_id", sid)).data ?? [];
      const act = pros.map((p) => p.professionals).filter((p): p is { id: string; full_name: string; active: boolean } => !!p && p.active);
      if (!act.length) { say("Nenhum profissional atende este serviço no momento. Digite *menu*."); go("menu", {}); }
      else { say("Com qual profissional?\n" + act.map((p, i) => `${i + 1}. ${p.full_name}`).join("\n")); go("book_pro", { serviceId: sid, pros: act.map((p) => p.id) }); }
    }
  } else if (state === "book_pro" || state === "resched_date" || state === "book_date") {
    if (state === "book_pro") {
      const ids = ctx.pros as string[];
      const c = parseChoice(text, ids.length);
      if (!c) say("Responda com o número do profissional.");
      else { say("Para qual data? Envie no formato DD/MM (ex.: 15/11), ou *hoje* / *amanhã*."); go("book_date", { ...ctx, professionalId: ids[c - 1] }); }
    } else {
      const d = parseBrDate(text, now);
      if (!d) say("Não entendi a data. Use DD/MM, por exemplo 15/11.");
      else {
        const slots = await getSlots(sb, { professionalId: ctx.professionalId as string, serviceId: ctx.serviceId as string, date: d, ignoreAppointmentId: ctx.apptId as string | undefined });
        const shown = slots.slice(0, 12);
        if (!shown.length) {
          const alts = await suggestAlternatives(sb, { professionalId: ctx.professionalId as string, serviceId: ctx.serviceId as string, date: d }, 5);
          say("Não há horários livres nesta data." + (alts.length ? " Próximas opções: " + alts.map((a) => `${a.date.slice(8)}/${a.date.slice(5, 7)} ${a.time}`).join(", ") + ". Envie outra data." : " Envie outra data."));
        } else {
          say(`Horários disponíveis em ${d.slice(8)}/${d.slice(5, 7)}:\n` + shown.map((t, i) => `${i + 1}. ${t}`).join("\n"));
          go(state === "book_date" ? "book_time" : "resched_time", { ...ctx, date: d, slots: shown });
        }
      }
    }
  } else if (state === "book_time" || state === "resched_time") {
    const slots = ctx.slots as string[];
    const c = parseChoice(text, slots.length);
    if (!c) say("Responda com o número do horário.");
    else {
      const t = slots[c - 1];
      const svc = (await sb.from("services").select("name").eq("id", ctx.serviceId as string).single()).data;
      const pro = (await sb.from("professionals").select("full_name").eq("id", ctx.professionalId as string).single()).data;
      say(`Confirma ${svc?.name} com ${pro?.full_name} em ${(ctx.date as string).slice(8)}/${(ctx.date as string).slice(5, 7)} às ${t}?\n1. Sim\n2. Não`);
      go(state === "book_time" ? "book_confirm" : "resched_confirm", { ...ctx, time: t });
    }
  } else if (state === "book_confirm" || state === "resched_confirm") {
    const c = parseChoice(text, 2);
    if (c === 2) { say("Tudo bem, nada foi alterado. Digite *menu* para recomeçar."); go("menu", {}); }
    else if (c !== 1) say("Responda 1 para confirmar ou 2 para desistir.");
    else {
      const start = zonedToUtc(ctx.date as string, ctx.time as string).toISOString();
      let r: { ok: boolean; reason?: string; id?: string };
      if (state === "book_confirm") {
        const cust = await ensureCustomer();
        r = (await sb.rpc("book_appointment", { _customer: cust.id, _professional: ctx.professionalId as string, _service: ctx.serviceId as string, _start: start, _source: "whatsapp" })).data as typeof r;
      } else {
        const owns = await sb.from("appointments").select("id").eq("id", ctx.apptId as string).eq("customer_id", customer?.id ?? "").maybeSingle();
        r = owns.data ? (await sb.rpc("reschedule_appointment", { _id: ctx.apptId as string, _start: start })).data as typeof r : { ok: false, reason: "nao_encontrado" };
      }
      if (r?.ok) {
        const id = (r.id ?? (ctx.apptId as string)).slice(0, 8).toUpperCase();
        say(`✅ ${state === "book_confirm" ? "Agendamento confirmado" : "Reagendado"}!\nData: ${(ctx.date as string).slice(8)}/${(ctx.date as string).slice(5, 7)} às ${ctx.time}\n${settings.address ? "Endereço: " + settings.address + "\n" : ""}Código: ${id}`);
        go("menu", {});
      } else {
        say(`Esse horário deixou de estar disponível (${REASON_LABEL[r?.reason ?? ""] ?? "indisponível"}). Envie outra data no formato DD/MM.`);
        go(state === "book_confirm" ? "book_date" : "resched_date", { ...ctx, slots: undefined, time: undefined });
      }
    }
  } else if (state === "cancel_pick" || state === "resched_pick") {
    const ids = ctx.appts as string[];
    const c = parseChoice(text, ids.length);
    if (!c) say("Responda com o número do agendamento.");
    else {
      const a = (await sb.from("appointments").select("id,start_at,service_id,professional_id,customer_id").eq("id", ids[c - 1]).single()).data;
      if (!a || a.customer_id !== customer?.id) { say("Agendamento não encontrado."); go("menu", {}); }
      else if (new Date(a.start_at).getTime() - now.getTime() < minCancelH * 3600000) {
        say(`Alterações precisam ser feitas com pelo menos ${minCancelH}h de antecedência. Digite 6 no menu para falar com um atendente.`); go("menu", {});
      } else if (state === "cancel_pick") {
        say(`Confirma o cancelamento de ${fmtDate(a.start_at)} às ${fmtTime(a.start_at)}?\n1. Sim\n2. Não`); go("cancel_confirm", { apptId: a.id });
      } else {
        say("Para qual nova data? (DD/MM)"); go("resched_date", { apptId: a.id, serviceId: a.service_id, professionalId: a.professional_id });
      }
    }
  } else if (state === "cancel_confirm") {
    const c = parseChoice(text, 2);
    if (c === 1) {
      const owns = await sb.from("appointments").select("id").eq("id", ctx.apptId as string).eq("customer_id", customer?.id ?? "").maybeSingle();
      const r = owns.data ? (await sb.rpc("set_appointment_status", { _id: ctx.apptId as string, _status: "cancelled", _reason: "Cancelado pelo cliente via WhatsApp" })).data as { ok: boolean } : { ok: false };
      say(r.ok ? "Agendamento cancelado. Esperamos ver você em breve!" : "Não foi possível cancelar. Digite 6 no menu para falar com um atendente.");
      go("menu", {});
    } else if (c === 2) { say("Ok, o agendamento foi mantido."); go("menu", {}); }
    else say("Responda 1 para cancelar ou 2 para manter.");
  } else {
    say(menuText(settings.business_name)); go("menu_wait", {});
  }

  const savedState = await sb.from("whatsapp_conversations").update({
    state, context: ctx as never, last_message_at: now.toISOString(), last_inbound_at: now.toISOString(),
    expires_at: new Date(now.getTime() + EXPIRES_MIN * 60000).toISOString(), customer_id: customer?.id ?? null,
  }).eq("id", conv.id);
  if (savedState.error) throw savedState.error;

  for (const r of replies) {
    const res = await sendWhatsApp(args.phone, { type: "text", text: r }, { test: args.test, provider: args.provider });
    const savedReply = await sb.from("whatsapp_messages").insert({
      conversation_id: conv.id, provider_message_id: res.ok ? res.id : null, direction: "outbound", message_type: "text",
      content_summary: r.slice(0, 200), is_test: args.test,
      delivery_status: res.ok ? (res.test ? "simulated" : res.queued ? "queued" : "accepted") : "failed", error_code: res.ok ? null : String(res.status || res.error).slice(0, 60),
    });
    if (savedReply.error) throw savedReply.error;
    if (res.ok && res.queued) {
      const { reconcileConnectMessage } = await import("./connect.server");
      await reconcileConnectMessage(sb, res.id);
    }
    if (!res.ok && args.provider === "connect") throw new Error("bridge_reply_failed_review_required");
  }
  return { replies, duplicate: false };
}
