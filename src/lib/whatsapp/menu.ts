export function menuText(business: string) {
  return `Olá! Seja bem-vindo(a) à ${business}.\n\nComo podemos ajudar?\n\n1. Agendar horário\n2. Consultar meu agendamento\n3. Reagendar horário\n4. Cancelar horário\n5. Consultar serviços e preços\n6. Falar com um atendente`;
}

const WORDS: Record<string, number> = { agendar: 1, consultar: 2, reagendar: 3, cancelar: 4, servicos: 5, "serviços": 5, precos: 5, "preços": 5, atendente: 6, sim: 1, "não": 2, nao: 2 };

/** Returns 1..max for numeric or keyword answers, otherwise null. */
export function parseChoice(text: string, max: number): number | null {
  const t = text.trim().toLowerCase();
  const n = Number(t.replace(/[^\d]/g, ""));
  if (/^\d{1,2}[.)]?$/.test(t) && n >= 1 && n <= max) return n;
  const w = WORDS[t];
  if (w && w <= max) return w;
  return null;
}

export function isMenuWord(text: string) {
  return /^(menu|oi|olá|ola|inicio|início|voltar|bom dia|boa tarde|boa noite)$/i.test(text.trim());
}
