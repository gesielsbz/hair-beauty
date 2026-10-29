/** Normalizes a phone number to E.164. Assumes Brazil (+55) when no country code is present. */
export function normalizePhone(raw: string): string | null {
  if (!raw) return null;
  const hasPlus = raw.trim().startsWith("+");
  let digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  if (!hasPlus) {
    digits = digits.replace(/^0+/, "");
    if (digits.length === 10 || digits.length === 11) digits = "55" + digits;
  }
  if (digits.length < 8 || digits.length > 15 || digits.startsWith("0")) return null;
  if (digits.startsWith("55") && !(digits.length === 12 || digits.length === 13)) return null;
  return "+" + digits;
}

export function formatPhone(e164: string) {
  const m = e164.match(/^\+55(\d{2})(\d{4,5})(\d{4})$/);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : e164;
}

/** Hides the middle of the number for staff that only need partial info. */
export function maskPhone(e164: string) {
  return e164.replace(/^(\+\d{4})\d+(\d{4})$/, "$1•••••$2");
}
