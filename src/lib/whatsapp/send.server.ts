const GATEWAY_URL = "https://connector-gateway.lovable.dev/whatsapp";

export type SendResult = { ok: true; id: string | null; test: boolean } | { ok: false; status: number; error: string };

/** Sends via the official WhatsApp Cloud API through the Lovable connector gateway. In test mode nothing leaves the server. */
export async function sendWhatsApp(
  to: string,
  payload: { type: "text"; text: string } | { type: "template"; name: string; lang?: string; params: string[] },
  opts: { test: boolean },
): Promise<SendResult> {
  if (opts.test) return { ok: true, id: null, test: true };
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const waKey = process.env["WHATSAPP_API_KEY"];
  if (!lovableKey || !waKey) return { ok: false, status: 0, error: "whatsapp_nao_conectado" };
  const digits = to.replace(/\D/g, "");
  const body =
    payload.type === "text"
      ? { messaging_product: "whatsapp", to: digits, type: "text", text: { body: payload.text.slice(0, 4000) } }
      : {
          messaging_product: "whatsapp", to: digits, type: "template",
          template: { name: payload.name, language: { code: payload.lang ?? "pt_BR" }, components: payload.params.length ? [{ type: "body", parameters: payload.params.map((t) => ({ type: "text", text: t })) }] : [] },
        };
  try {
    const res = await fetch(`${GATEWAY_URL}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${lovableKey}`, "X-Connection-Api-Key": waKey, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) { console.error(`WhatsApp send failed [${res.status}]`); return { ok: false, status: res.status, error: text.slice(0, 300) }; }
    const json = JSON.parse(text) as { messages?: { id: string }[] };
    return { ok: true, id: json.messages?.[0]?.id ?? null, test: false };
  } catch {
    return { ok: false, status: 0, error: "falha_de_rede" };
  }
}

/** Free-form messages are only allowed within 24h of the customer's last inbound message. */
export function withinServiceWindow(lastInboundAt: string | null | undefined, now = new Date()) {
  if (!lastInboundAt) return false;
  return now.getTime() - new Date(lastInboundAt).getTime() < 24 * 3600 * 1000;
}
