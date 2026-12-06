import { splitSentences } from './segment';
import { isHeading } from './rules';
import type { Clause } from './types';

/**
 * EXPERIMENTAL tax checks. Not evaluated: CUAD has no tax labels, so there is no expert ground truth to score
 * these against. They are covered by synthetic unit tests only (test/tax.test.ts) and are shown in the UI under
 * "experimental — not evaluated". They never change the risk index.
 */
export interface TaxNote {
  id: string;
  ruleId: 'tax-withholding' | 'tax-withholding-grossup' | 'tax-indirect' | 'tax-indemnity' | 'tax-price-basis' | 'tax-price-basis-conflict';
  clauseId: string;
  title: string;
  quote: string;
  explanation: string;
}

const WITHHOLD = /\bwith(?:h(?:o|e)ld(?:ing)?|holding)\b.{0,80}\btax|\btax(?:es)?\b.{0,80}\bwith(?:h(?:o|e)ld|holding)|\bdeduct\w*\b.{0,60}\btax(?:es)?\b/i;
const GROSS_UP = /\bgross(?:ed)?[- ]?up\b|\badditional amounts?\b|\bsuch (?:additional )?amounts? as (?:are|may be|is) necessary\b|\bnet amount\b.{0,80}\b(?:equal|would have)\b/i;
const INDIRECT = /\bVAT\b|\bvalue[- ]added tax|\bGST\b|\bsales(?:,| and| or)? (?:and )?(?:use )?tax|\buse tax|\bindirect tax(?:es)?\b|\bexcise\b|\bconsumption tax/i;
const INDEMNITY = /\bindemnif\w*\b.{0,140}\btax(?:es|ation)?\b|\btax(?:es|ation)?\b.{0,140}\bindemnif\w*|\btax indemnit/i;
const PRICE = /\b(?:price|prices|fees?|charges?|compensation|consideration|rate|amount)\b.{0,140}(?:€|\$|£|\b(?:EUR|USD|GBP|TRY|CHF)\b\s?\d|\d[\d,.]*\s?(?:EUR|USD|GBP|TRY|CHF|euros?|dollars?)\b)/i;
const INCLUSIVE = /\b(?:inclusive of|including|incl\.?)\s+(?:all\s+)?(?:applicable\s+)?(?:VAT|tax(?:es)?|GST|sales tax)\b|\btax(?:es)? (?:are|is) included\b/i;
const EXCLUSIVE = /\b(?:exclusive of|excluding|excl\.?|plus|net of)\s+(?:all\s+)?(?:applicable\s+)?(?:VAT|tax(?:es)?|GST|sales tax)\b|\btax(?:es)? (?:are|is) not included\b|\bexclusive of (?:all )?(?:applicable )?(?:taxes|duties)/i;

export function taxNotes(clauses: Clause[]): TaxNote[] {
  const out: TaxNote[] = [];
  const add = (n: Omit<TaxNote, 'id'>) => {
    if (out.some((o) => o.ruleId === n.ruleId && o.clauseId === n.clauseId)) return;
    out.push({ id: `t${out.length + 1}`, ...n });
  };
  const price: { clauseId: string; s: string }[] = [];
  const incl: { clauseId: string; s: string }[] = [];
  const excl: { clauseId: string; s: string }[] = [];
  for (const c of clauses) {
    if (c.id === '0') continue;
    for (const s of splitSentences(c.text)) {
      if (isHeading(s)) continue;
      if (WITHHOLD.test(s)) {
        const gross = GROSS_UP.test(s);
        add({
          ruleId: gross ? 'tax-withholding-grossup' : 'tax-withholding',
          clauseId: c.id,
          quote: s,
          title: gross ? 'Withholding tax with a gross-up' : 'Withholding tax, no gross-up in this sentence',
          explanation: gross
            ? 'If tax must be withheld from a payment, the payer tops the payment up so the payee still receives the full amount. Good for the payee, a real extra cost for the payer on cross-border payments.'
            : 'If the payer has to withhold tax (common on cross-border royalties, licence fees and some services), the payee receives less and must reclaim it, e.g. under a double tax treaty. Ask who bears it: a gross-up, or at least a duty to provide withholding certificates.',
        });
      }
      if (INDIRECT.test(s))
        add({
          ruleId: 'tax-indirect',
          clauseId: c.id,
          quote: s,
          title: 'VAT / sales tax allocation',
          explanation: 'Says who pays VAT or sales tax. Check that the price basis (net or gross) is clear, who issues a valid tax invoice, and, cross-border, whether the reverse-charge mechanism applies so neither side pays tax twice.',
        });
      if (INDEMNITY.test(s))
        add({
          ruleId: 'tax-indemnity',
          clauseId: c.id,
          quote: s,
          title: 'Tax indemnity',
          explanation: 'One side covers the other\'s tax costs (often including penalties and interest). Check which taxes are covered (never the other side\'s own income tax), for how long claims can be made, and whether it sits under the liability cap.',
        });
      if (PRICE.test(s)) price.push({ clauseId: c.id, s });
      if (INCLUSIVE.test(s)) incl.push({ clauseId: c.id, s });
      if (EXCLUSIVE.test(s)) excl.push({ clauseId: c.id, s });
    }
  }
  if (incl.length && excl.length)
    add({
      ruleId: 'tax-price-basis-conflict',
      clauseId: incl[0].clauseId,
      quote: incl[0].s,
      title: 'Price is stated both inclusive and exclusive of tax',
      explanation: `One sentence treats amounts as including tax, another (§${excl[0].clauseId}) as excluding it. On a taxable supply that difference is the full VAT rate. Make one basis apply to every amount.`,
    });
  else if (price.length && !incl.length && !excl.length)
    add({
      ruleId: 'tax-price-basis',
      clauseId: price[0].clauseId,
      quote: price[0].s,
      title: 'Price does not say whether tax is included',
      explanation: 'No sentence says whether the amounts include or exclude VAT / sales tax. If the supply is taxable, the buyer may argue the price is tax-inclusive, which costs the seller the whole tax amount. State "exclusive of VAT (or equivalent), which is payable in addition".',
    });
  return out;
}
