/** Integration check for explicitly seeded ZZTEST rows only. Never calls WhatsApp or enables the provider. */
import assert from 'node:assert/strict';
const endpoint = new URL('/api/public/whatsapp/connect', process.env.AGENDA_CHECK_URL || 'http://localhost:8080');
const token = process.env.CONNECT_WHATSAPP_BRIDGE_TOKEN;
if (!token) throw new Error('Chave do teste ausente');
async function post(body) {
  const response = await fetch(endpoint, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), redirect: 'error' });
  assert.equal(response.status, 200, 'Ponte deve aceitar apenas as reservas temporárias explicitamente criadas para este teste.');
  return response.json();
}
await post({ action: 'event', event: { kind: 'status', id: 'ZZTEST-remote-c001', status: 'read', timestamp: 1800000002000 } });
const body = { action: 'result', id: '00000000-0000-4000-8000-00000000c001', claim: '00000000-0000-4000-8000-00000000c011', status: 'sent', remoteId: 'ZZTEST-remote-c001', timestamp: 1800000001000 };
const first = await post(body);
assert.equal(first.status, 'read', 'Recibo antecipado deve ser reconciliado.');
const replay = await post({ ...body, timestamp: 1800000009999 });
assert.equal(replay.status, 'read', 'Envio antigo não pode regredir leitura.');
assert.deepEqual(replay.statusTimes, first.statusTimes, 'Reentrega não pode substituir horários já registrados.');
const unknown = await post({ action: 'result', id: '00000000-0000-4000-8000-00000000c002', claim: '00000000-0000-4000-8000-00000000c012', status: 'unknown', error: 'ZZTEST interrupted', timestamp: 1800000001000 });
assert.equal(unknown.status, 'unknown', 'Resultado ambíguo deve ficar desconhecido, sem reenvio.');
console.log('PASS: PostgreSQL reconciliou recibo antecipado, preservou ordem/horários e manteve resultado desconhecido. Nenhum WhatsApp enviado.');
