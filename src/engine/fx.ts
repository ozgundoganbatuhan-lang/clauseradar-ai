export interface Money {
  currency: string;
  amount: number;
  raw: string;
}

const CUR: Record<string, string> = { '€': 'EUR', $: 'USD', '£': 'GBP', '₺': 'TRY' };

/** Finds monetary amounts like "EUR 480,000", "USD 9,500", "€12.000,50", "$36,000". */
export function findAmounts(text: string): Money[] {
  const out: Money[] = [];
  const re = /\b(EUR|USD|GBP|TRY|CHF|AED|JPY)\s?([\d][\d.,]*\d|\d)|([€$£₺])\s?([\d][\d.,]*\d|\d)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const currency = m[1] ?? CUR[m[3]];
    const num = parseAmount(m[2] ?? m[4]);
    if (num > 0) out.push({ currency, amount: num, raw: m[0] });
  }
  return out;
}

export function parseAmount(s: string): number {
  // "480,000" / "12.000,50" / "9,500.75"
  const lastSep = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'));
  const decimals = lastSep >= 0 ? s.length - lastSep - 1 : 0;
  if (lastSep >= 0 && decimals > 0 && decimals <= 2) {
    const int = s.slice(0, lastSep).replace(/[.,]/g, '');
    return Number(`${int}.${s.slice(lastSep + 1)}`);
  }
  return Number(s.replace(/[.,]/g, ''));
}

/** The largest amount is used as the contract value for the FX stress test. */
export function contractValue(text: string): Money | null {
  const all = findAmounts(text);
  if (!all.length) return null;
  return all.reduce((a, b) => (b.amount > a.amount ? b : a));
}

export function fxImpact(value: number, movePct: number): number {
  return Math.round((value * movePct) / 100);
}

export function fmt(m: { currency: string; amount: number }): string {
  return `${m.currency} ${m.amount.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
}
