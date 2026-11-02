#!/usr/bin/env bash
# Concurrent booking tests against the database. Creates TEST-tagged temporary
# records, runs parallel sessions, then deletes everything it created.
set -u
TAG="ZZTEST-$(date +%s)"
CLAIMS="set request.jwt.claims='{\"role\":\"service_role\"}';"
q() { psql -qAt -v ON_ERROR_STOP=1 -c "$CLAIMS $1"; }
pass=0; fail=0
check() { if [ "$2" = "$3" ]; then echo "PASS $1 ($2)"; pass=$((pass+1)); else echo "FAIL $1: esperado $3, obtido $2"; fail=$((fail+1)); fi; }

DAY=$(psql -qAt -c "select d::date from generate_series(current_date+3, current_date+20, '1 day') d where extract(dow from d) between 2 and 5 and not d::date = any((select holidays from business_settings limit 1)) limit 1")
WD=$(psql -qAt -c "select extract(dow from date '$DAY')::int")
TZ=$(psql -qAt -c "select timezone from business_settings limit 1")
at() { echo "(timestamp '$DAY $1' at time zone '$TZ')"; }

PRO=$(q "insert into professionals(full_name) values ('$TAG pro') returning id" | tail -1)
PRO2=$(q "insert into professionals(full_name) values ('$TAG pro2') returning id" | tail -1)
SVC=$(q "insert into services(name,duration_minutes,buffer_after_minutes) values ('$TAG svc',30,10) returning id" | tail -1)
CUS=$(q "insert into customers(full_name,phone_e164) values ('$TAG c','+5500000$RANDOM') returning id" | tail -1)
q "insert into professional_services values ('$PRO','$SVC'),('$PRO2','$SVC');
   insert into working_hours(professional_id,weekday,start_time,end_time) values ('$PRO',$WD,'09:00','18:00'),('$PRO2',$WD,'09:00','18:00');" >/dev/null

book() { q "select book_appointment('$CUS','${2:-$PRO}','$SVC',$(at "$1"))->>'ok'" | tail -1; }
parallel() { # n sessions, all start at the same instant
  local n=$1; shift; rm -f /tmp/bk.*
  for i in $(seq 1 "$n"); do ( "$@" "$i" > /tmp/bk.$i ) & done; wait
  cat /tmp/bk.* | grep -c true
}

# 1) 20 sessões no mesmo horário
c=$(parallel 20 bash -c "$(declare -f q at book); CLAIMS=\"$CLAIMS\" DAY=$DAY TZ='$TZ' CUS=$CUS PRO=$PRO SVC=$SVC book 10:00")
check "20 reservas simultâneas no mesmo horário" "$c" 1
# 2) sobreposição parcial simultânea (10:45 e 11:00 com buffer 10min)
rm -f /tmp/bk.*; (book 10:45 > /tmp/bk.a) & (book 11:00 > /tmp/bk.b) & wait
check "sobreposição parcial simultânea" "$(cat /tmp/bk.a /tmp/bk.b | grep -c true)" 1
# 3) mesmo horário, profissionais diferentes -> ambos ok
rm -f /tmp/bk.*; (book 14:00 "$PRO" > /tmp/bk.a) & (book 14:00 "$PRO2" > /tmp/bk.b) & wait
check "profissionais diferentes no mesmo horário" "$(cat /tmp/bk.a /tmp/bk.b | grep -c true)" 2
# 4) reagendamento x nova reserva no mesmo destino
A=$(q "select id from appointments where professional_id='$PRO' and start_at=$(at 10:00)" | tail -1)
rm -f /tmp/bk.*
(q "select reschedule_appointment('$A',$(at 15:00))->>'ok'" | tail -1 > /tmp/bk.a) & (book 15:00 > /tmp/bk.b) & wait
check "reagendamento x reserva simultâneos" "$(cat /tmp/bk.a /tmp/bk.b | grep -c true)" 1
# 5) bloqueio x reserva simultâneos: nunca reserva dentro de bloqueio já confirmado
rm -f /tmp/bk.*
(q "insert into availability_blocks(professional_id,start_at,end_at) values ('$PRO',$(at 16:00),$(at 17:00))" >/dev/null; echo blk > /tmp/bk.a) & (sleep 0.05; book 16:00 > /tmp/bk.b) & wait
check "reserva após bloqueio concorrente" "$(cat /tmp/bk.b)" false
# 6) bypass: UPDATE direto como usuário autenticado
r=$(psql -qAt -c "set role authenticated; update appointments set start_at=$(at 15:00) where professional_id='$PRO'" 2>&1 | grep -c "permission denied")
check "UPDATE direto bloqueado para usuários" "$r" 1
# 7) bypass: mesmo com privilégio, mover start_at sem occupied é recalculado e barrado
B=$(q "select id from appointments where professional_id='$PRO' and start_at=$(at 10:45) or (professional_id='$PRO' and start_at=$(at 11:00)) limit 1" | tail -1)
r=$(q "update appointments set start_at=$(at 15:00) where id='$B'" 2>&1 | grep -c "appointments_no_overlap")
check "UPDATE privilegiado sem recalcular ocupação" "$r" 1
# 8) reativar cancelado sobre horário ocupado
C=$(q "select id from appointments where professional_id='$PRO' and start_at=$(at 15:00) limit 1" | tail -1)
q "select set_appointment_status('$C','cancelled')" >/dev/null
r=$(q "update appointments set status='confirmed' where id='$C'" 2>&1 | grep -c "reactivated")
check "reativação de cancelado bloqueada" "$r" 1
# 9) horário liberado por cancelamento pode ser reservado
check "cancelamento libera horário" "$(book 15:00)" true
# 10) nenhuma sobreposição ativa ao final
o=$(psql -qAt -c "select count(*) from appointments a join appointments b on a.id<b.id and a.professional_id=b.professional_id and a.occupied && b.occupied where a.status in ('pending','confirmed') and b.status in ('pending','confirmed') and a.professional_id in ('$PRO','$PRO2')")
check "sobreposições ativas no banco" "$o" 0

# cleanup
q "delete from notification_jobs where appointment_id in (select id from appointments where professional_id in ('$PRO','$PRO2'));
   delete from audit_logs where entity_id in (select id from appointments where professional_id in ('$PRO','$PRO2'));
   delete from appointments where professional_id in ('$PRO','$PRO2');
   delete from availability_blocks where professional_id in ('$PRO','$PRO2');
   delete from working_hours where professional_id in ('$PRO','$PRO2');
   delete from professional_services where professional_id in ('$PRO','$PRO2');
   delete from professionals where id in ('$PRO','$PRO2'); delete from services where id='$SVC'; delete from customers where id='$CUS';" >/dev/null
left=$(psql -qAt -c "select count(*) from professionals where full_name like 'ZZTEST-%'")
echo "Limpeza: $left registros de teste restantes"
echo "Resultado: $pass passaram, $fail falharam"; [ "$fail" = 0 ]
