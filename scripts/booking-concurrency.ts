// Concurrent booking test through the real API as a signed-in admin.
// Usage: bun scripts/booking-concurrency.ts  (creates ZZTEST-* records; clean up afterwards with a privileged delete)
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";

const env = Object.fromEntries(readFileSync(".env", "utf8").split("\n").filter((l) => l.includes("=")).map((l) => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")]; }));
const minted = JSON.parse(readFileSync(`${homedir()}/.cache/lovable-auth/session.json`, "utf8"));
const token = minted.session.access_token as string;
const mk = () => createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
const sb = mk();
const TAG = `ZZTEST-${Date.now()}`;
let pass = 0, fail = 0;
const check = (name: string, got: unknown, want: unknown) => { const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++; console.log(`${ok ? "PASS" : "FAIL"} ${name}: obtido ${JSON.stringify(got)}${ok ? "" : `, esperado ${JSON.stringify(want)}`}`); };
const must = <T,>(r: { data: T; error: unknown }) => { if (r.error) throw r.error; return r.data; };

// a weekday 3+ days ahead, Tue–Fri; times in São Paulo (UTC-3)
const d = new Date(); d.setUTCDate(d.getUTCDate() + 3); while (![2, 3, 4, 5].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() + 1);
const DAY = d.toISOString().slice(0, 10), WD = d.getUTCDay();
const at = (t: string) => new Date(`${DAY}T${t}:00-03:00`).toISOString();

const pro = must(await sb.from("professionals").insert({ full_name: `${TAG} pro` }).select("id").single()).id;
const pro2 = must(await sb.from("professionals").insert({ full_name: `${TAG} pro2` }).select("id").single()).id;
const svc = must(await sb.from("services").insert({ name: `${TAG} svc`, duration_minutes: 30, buffer_after_minutes: 10 }).select("id").single()).id;
const cus = must(await sb.from("customers").insert({ full_name: `${TAG} c`, phone_e164: `+55119${String(Date.now()).slice(-8)}` }).select("id").single()).id;
must(await sb.from("professional_services").insert([{ professional_id: pro, service_id: svc }, { professional_id: pro2, service_id: svc }]));
must(await sb.from("working_hours").insert([pro, pro2].map((p) => ({ professional_id: p, weekday: WD, start_time: "09:00", end_time: "18:00" }))));

// separate clients = separate HTTP requests/DB transactions, fired together
const book = (t: string, p = pro) => mk().rpc("book_appointment", { _customer: cus, _professional: p, _service: svc, _start: at(t) }).then((r) => r.data as { ok: boolean; id?: string; reason?: string });
const oks = (rs: { ok: boolean }[]) => rs.filter((r) => r?.ok).length;

const r1 = await Promise.all(Array.from({ length: 20 }, () => book("10:00")));
check("20 reservas simultâneas, mesmo profissional e horário", oks(r1), 1);
check("motivo das recusas", [...new Set(r1.filter((r) => !r.ok).map((r) => r.reason))], ["conflito"]);
check("sobreposição parcial simultânea 10:45 x 11:00 (buffer 10 min)", oks(await Promise.all([book("10:45"), book("11:00")])), 1);
check("encostado com buffer: 10:30 após 10:00–10:30+10", (await book("10:30")).reason, "conflito");
check("mesmo horário, profissionais diferentes", oks(await Promise.all([book("14:00", pro), book("14:00", pro2)])), 2);
const a10 = r1.find((r) => r.ok)!.id!;
const [rs, bk] = await Promise.all([mk().rpc("reschedule_appointment", { _id: a10, _start: at("15:00") }).then((r) => r.data as { ok: boolean }), book("15:00")]);
check("reagendamento x nova reserva no mesmo destino", oks([rs, bk]), 1);
const [blk, b16] = await Promise.all([mk().from("availability_blocks").insert({ professional_id: pro, start_at: at("16:00"), end_at: at("17:00") }), new Promise((r) => setTimeout(r, 30)).then(() => book("16:00"))]);
const blockSaved = !blk.error;
const overlapBlock = b16.ok && blockSaved;
check("bloqueio x reserva simultâneos não deixam reserva dentro do bloqueio", overlapBlock, false);
const upd = await sb.from("appointments").update({ start_at: at("14:00") }).eq("professional_id", pro).select("id");
check("UPDATE direto pela API (contornar funções)", upd.error ? "negado" : `${upd.data?.length} linhas`, "negado");
const ins = await sb.from("appointments").insert({ customer_id: cus, professional_id: pro, service_id: svc, start_at: at("14:00"), end_at: at("14:30"), occupied: `[${at("14:00")},${at("14:30")})` });
check("INSERT direto pela API", ins.error ? "negado" : "aceito", "negado");
const free = (await book("15:00")).ok ? null : true;
const target = rs.ok ? a10 : (bk as { id?: string }).id!;
must(await sb.rpc("set_appointment_status", { _id: target, _status: "cancelled" }));
check("cancelado não volta a ativo", ((await sb.rpc("set_appointment_status", { _id: target, _status: "confirmed" })).data as { reason?: string }).reason, "status_final");
check("cancelamento libera o horário (2 simultâneas)", oks(await Promise.all([book("15:00"), book("15:00")])), free ? 1 : 0);
const rows = must(await sb.from("appointments").select("start_at,end_at,status").in("professional_id", [pro]).in("status", ["pending", "confirmed"]));
const ov = rows.filter((x, i) => rows.some((y, j) => j > i && +new Date(x.start_at) < +new Date(y.end_at) + 600000 && +new Date(y.start_at) < +new Date(x.end_at) + 600000)).length;
check("sobreposições ativas no banco ao final", ov, 0);
console.log(`\nResultado: ${pass} passaram, ${fail} falharam  (tag ${TAG})`);
process.exit(fail ? 1 : 0);
