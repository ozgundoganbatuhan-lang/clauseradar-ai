import { splitSentences, sideOf } from './segment';
import type { Category, Clause, Finding, Party, Severity, Side } from './types';

/**
 * Deterministic rule engine. Works fully offline and is the baseline the AI layer
 * is merged with. Every rule looks at ONE sentence, so every finding quotes a
 * verbatim sentence of the contract.
 */

export interface RuleContext {
  parties: Party[];
  you: Party | null;
  /** The party that is not `you` (first other detected party). */
  other: Party | null;
}

interface Hit {
  severity: Severity;
  /** Which side the sentence hurts. 'both' = mutual burden; a party name resolves to its side. */
  hurts: Side | 'both' | string | null;
  explanation: string;
  suggestion: string;
  title?: string;
  confidence?: number;
}

export interface Rule {
  id: string;
  category: Category;
  title: string;
  test: (sentence: string, ctx: RuleContext) => Hit | null;
}

const NUM_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10, fourteen: 14, fifteen: 15, thirty: 30, sixty: 60, ninety: 90 };

/** Reads "one hundred twenty (120) days", "120 days", "thirty days". */
export function daysIn(s: string): number[] {
  const out: number[] = [];
  const re = /(?:\((\d{1,3})\)|\b(\d{1,3})\b|\b(one|two|three|four|five|six|seven|ten|fourteen|fifteen|thirty|sixty|ninety)\b)\s*(?:calendar\s+|business\s+)?days?\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const n = m[1] ?? m[2];
    out.push(n ? Number(n) : NUM_WORDS[m[3].toLowerCase()]);
  }
  return out;
}

export function monthsIn(s: string): number[] {
  const out: number[] = [];
  const re = /(?:\((\d{1,2})\)|\b(\d{1,2})\b|\b(one|two|three|four|five|six|seven|ten)\b)\s*(?:calendar\s+)?months?\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) out.push(m[3] ? NUM_WORDS[m[3].toLowerCase()] : Number(m[1] ?? m[2]));
  return out;
}

/** Notice period in days, reading "ninety (90) days", "six months", "3 months". 0 = none stated. */
export function noticeDays(s: string): number {
  const days = daysIn(s);
  return days.length ? Math.max(...days) : Math.max(0, ...monthsIn(s).map((m) => m * 30));
}

export function yearsIn(s: string): number[] {
  const out: number[] = [];
  const re = /(?:\((\d{1,2})\)|\b(\d{1,2})\b)\s*years?\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) out.push(Number(m[1] ?? m[2]));
  return out;
}

const PARTY = String.raw`(?:the\s+)?([A-Z][a-z]+)(?:'s)?`;
const subj = (re: RegExp, s: string) => s.match(re)?.[1] ?? null;
/** Looser party name for real-world contracts: also all-caps and CamelCase names ("VOTOCAST", "eBix" excluded). */
const NAME = String.raw`\b(?:the\s+)?([A-Z][A-Za-z]+)`;
const NOT_A_PARTY = /^(?:Either|Neither|Each|Any|Both|Party|Parties|This|Such|It|No|Notwithstanding|In|The|If|Upon|All|Nothing|Except|Subject|During|Agreement)$/i;
/** First capture of `re` if it looks like a party name, else null. */
function actor(re: RegExp, s: string): string | null {
  const n = s.match(re)?.[1];
  if (!n || NOT_A_PARTY.test(n)) return null;
  return /^[A-Z]{4,}$/.test(n) ? n.charAt(0) + n.slice(1).toLowerCase() : n; // "COMPANY" -> "Company"

}
const MUTUAL = /\b(?:either|neither|each)\s+party\b|\bboth parties\b|\bthe parties\b/i;


const CAUSE = /\b(?:if|in the event|upon the occurrence|breach|default|for cause|insolven|bankrupt|fails?|failure|material|violat|change (?:of|in) control|ceases?|cessation|expir|non-?payment|terminat(?:es|ed) (?:by|for))\b/i;
const AT_WILL = /for convenience|for any (?:or no )?reason|without cause|for non-cause|with or without cause|in (?:its|their) (?:sole|absolute|sole and absolute) discretion|at any time|for no reason|no further obligation/i;

/** "Licensor reserves the right to terminate ... for any reason", "Licensee can terminate ... with 180 days' notice". */
function looseConvenience(s: string): [string, string] | null {
  const m =
    s.match(new RegExp(`${NAME}\\s+(?:may|can)(?:,[^,]{0,60},)?\\s+(?:voluntarily\\s+)?terminate\\b`)) ??
    s.match(new RegExp(`${NAME}\\s+(?:may|can|shall have the (?:absolute |sole )?right to|has the (?:absolute |sole )?right to|reserves the right to|is entitled to)\\s+(?:at any time\\s+)?terminate\\b`)) ??
    s.match(new RegExp(`(?:may|can) be terminated by ${NAME}`));
  if (!m || NOT_A_PARTY.test(m[1])) return null;
  const tail = s.slice((m.index ?? 0) + m[0].length);
  // Only an exit right that needs no reason is "for convenience". Words such as "if", "breach" or "for cause" mean a conditional right.
  if (!AT_WILL.test(tail) && !/\bnotice\b/i.test(tail)) return null;
  if ((CAUSE.test(s) || /\bshould\b/i.test(s)) && !/for convenience|for any reason|without cause|with or without cause/i.test(s)) return null;
  return [m[0], m[1]];
}

/** Either party may walk away without a reason. */
function mutualConvenience(s: string): Hit | null {
  if (!/terminat|cancel/i.test(s)) return null;
  if (!AT_WILL.test(s) && !/\bnotice\b/i.test(s)) return null;
  if ((CAUSE.test(s.replace(/wishing to terminate/i, '')) || /\bshould\b/i.test(s)) && !/for convenience|for any (?:or no )?reason|without cause|for non-cause/i.test(s)) return null;
  const d = Math.min(...[...daysIn(s), ...monthsIn(s).map((x) => x * 30)].filter((x) => x > 0), Infinity);
  const days = Number.isFinite(d) ? d : 0;
  return {
    severity: 'amber',
    hurts: 'both',
    title: days ? `Either side can walk away on ${days} days' notice` : 'Either side can walk away at any time',
    explanation: days >= 90
      ? `Both parties can exit without a reason on ${days} days' notice. It is mutual, but it means the stated term is not a commitment: plan your investment around a ${days}-day horizon.`
      : `Both parties can exit without giving a reason${days ? ` on only ${days} days' notice` : ', with no minimum notice'}. If you invest up front (stock, staff, set-up), that investment is not protected.`,
    suggestion: days >= 90 ? 'Neither party may terminate for convenience during the first twelve (12) months; thereafter either party may do so on ninety (90) days\' written notice.' : 'Either party may terminate this Agreement for convenience on not less than ninety (90) days\' written notice, effective no earlier than the end of the first contract year. On termination, the terminating party shall pay for goods delivered and services performed up to the termination date.',
  };
}

/** "Distributor agrees not to represent or sell other products which are deemed to be competitive". */
function looseNonCompete(s: string): [string, string] | null {
  if (!/compet|similar|same (?:or|type)|identical|other products|during the term|for a period of/i.test(s)) return null;
  const m =
    s.match(new RegExp(`${NAME}\\s+(?:shall|will|agrees?|undertakes?|covenants?)\\s+(?:not|to not|not to)\\s+(?:,?\\s*(?:directly or indirectly|either directly or indirectly),?\\s+)?(?:engage|compete|represent|sell|offer|develop|market|manufacture|distribute|promote|provide|research|discover|commercialize|commercially offer|participate|be involved|own|operate|invest)`)) ??
    s.match(new RegExp(`neither ${NAME}\\s+nor[^.]*?(?:will|shall)\\s+(?:engage|compete|represent|sell|offer|develop|market|manufacture|distribute|promote|provide|research|discover|participate|commercialize)`, 'i'));
  if (!m || NOT_A_PARTY.test(m[1])) return null;
  return [m[0], m[1]];
}

const PRE_EXISTING = /(pre-existing|background|know-how|tools|templates)/i;
/** Removes carve-outs such as "Except for Pre-Existing Materials and Third-Party Materials," so they do not count as a grant. */
export function withoutCarveOuts(s: string): string {
  return s.replace(/\b(?:except(?:\s+for)?|excluding|other than|save for|but not|not including|with the exception of)\s+[^,;:.]*?(?:pre-existing|background|know-how|tools|templates)[^,;:.]*/gi, ' ');
}

export const RULES: Rule[] = [
  {
    id: 'ld-uncapped',
    category: 'Penalties',
    title: 'Uncapped penalty / liquidated damages',
    test: (s) => {
      if (!/\b(liquidated damages|penalty|penalties)\b/i.test(s)) return null;
      // "penalties" in an indemnity or tax list ("losses, fines, penalties") is not a delay penalty.
      if (!/liquidated damages/i.test(s) && !/\b(delay|late|per (?:day|week)|each day|%)/i.test(s)) return null;
      if (/^\W*(?:specific performance and )?liquidated damages\W*$/i.test(s)) return null; // a bare heading
      if (/waiver|deemed (?:as )?a waiver/i.test(s)) return null;
      const pct = s.match(/(\d+(?:\.\d+)?)\s*%[^.;]*?\bper\s+(day|week)/i);
      const uncapped = /without (any )?(cap|limit)/i.test(s) || !/\b(cap|capped|maximum|not exceed)/i.test(s);
      if (!pct && !uncapped) return null;
      const rate = pct ? Number(pct[1]) * (pct[2].toLowerCase() === 'week' ? 1 / 7 : 1) : 0;
      const severity: Severity = rate >= 1 || (pct && uncapped) ? 'red' : 'amber';
      const who = subj(new RegExp(`${PARTY}\\s+shall pay`), s);
      const daysToWipeOut = rate > 0 ? Math.ceil(100 / rate) : null;
      return {
        severity,
        hurts: who ?? 'provider',
        explanation:
          `A ${pct ? pct[1] + '% per ' + pct[2].toLowerCase() : 'per-delay'} penalty${uncapped ? ' with no ceiling' : ''} can exceed the value of the order` +
          (daysToWipeOut ? ` — after ~${daysToWipeOut} days of delay it consumes 100% of the order value.` : '.') +
          ' Some laws let a court reduce or refuse a penalty that is not a genuine pre-estimate of loss, but others do not (under German law a penalty promised by a merchant cannot be reduced by the court, HGB § 348), so negotiate a cap now rather than rely on a court.',
        suggestion: `If delivery is delayed for reasons within ${who ? 'the ' + who + "'s" : 'the delivering party\'s'} reasonable control, liquidated damages of 0.5% of the value of the delayed goods per full week of delay shall apply, capped at 5% of the value of the delayed goods, as the sole and exclusive remedy for delay.`,
      };
    },
  },
  {
    id: 'payment-term',
    category: 'Payment',
    title: 'Long payment term',
    test: (s) => {
      if (!/\b(pay|payment|invoice)/i.test(s) || /\binterest\b/i.test(s)) return null;
      const days = daysIn(s).filter((d) => d >= 7);
      if (!days.length || !/\bwithin|\bnet\b|\bdue\b/i.test(s)) return null;
      const d = Math.max(...days);
      const severity: Severity = d > 60 ? 'red' : d > 30 ? 'amber' : 'green';
      const discretion = /sole discretion/i.test(s);
      return {
        severity: discretion ? 'red' : severity,
        hurts: 'provider',
        title: discretion ? 'Payment depends on the other side\'s sole discretion' : severity === 'green' ? 'Payment term is reasonable' : `Payment term of ${d} days`,
        explanation:
          severity === 'green' && !discretion
            ? `${d}-day payment terms are within common B2B practice (EU Late Payment Directive default: 30–60 days).`
            : `${d} days of credit means you finance the counterparty's working capital${discretion ? ', and the clock only starts when they "approve" at their sole discretion — so it may never start' : ''}. Under the EU Late Payment Directive, a payment period between businesses may exceed 60 days only if it is expressly agreed and not grossly unfair to the creditor.`,
        suggestion:
          severity === 'green' && !discretion
            ? ''
            : `Payment is due within thirty (30) days of the invoice date. Deliverables are deemed accepted unless reasonable written objections are raised within ten (10) days of delivery.`,
      };
    },
  },
  {
    id: 'late-interest',
    category: 'Payment',
    title: 'Late-payment interest',
    test: (s) => {
      if (/no interest shall accrue/i.test(s)) {
        return {
          severity: 'amber',
          hurts: 'provider',
          title: 'No interest on late payment',
          explanation: 'Without late-payment interest there is no incentive to pay on time. Some laws limit clauses that exclude late-payment interest between businesses (for example German law, BGB § 288(6), and the EU Late Payment Directive), so this wording may not have the effect it states: check with a lawyer.',
          suggestion: 'Late payments shall accrue interest at the statutory rate for commercial transactions (or 1% per month, whichever is lower) from the due date until payment in full.',
        };
      }
      const m = s.match(/(\d+(?:\.\d+)?)\s*%\s*(?:per|a|each)\s*month/i);
      if (!m || !/interest|late/i.test(s)) return null;
      const r = Number(m[1]);
      return {
        severity: r > 1.5 ? 'red' : r > 1 ? 'amber' : 'green',
        hurts: 'customer',
        explanation: `${r}% per month compounds to ~${((Math.pow(1 + r / 100, 12) - 1) * 100).toFixed(0)}% per year — well above typical statutory commercial rates.`,
        suggestion: r > 1 ? 'Undisputed late payments accrue interest at 1% per month (or the maximum permitted by law, if lower) after written notice of non-payment.' : '',
      };
    },
  },
  {
    id: 'fx-borne',
    category: 'FX & Currency',
    title: 'Exchange-rate risk shifted to one party',
    test: (s) => {
      if (!/(exchange rate|currency (conversion|fluctuation|risk)|conversion costs|bank charges|transfer fees)/i.test(s)) return null;
      const who = subj(/borne (?:solely )?by\s+(?:the\s+)?([A-Z][a-z]+)/, s) ?? subj(new RegExp(`${PARTY}\\s+bears`), s);
      const solely = /\bsolely\b|\ball\b/i.test(s);
      return {
        severity: solely && /exchange rate|fluctuation|risk/i.test(s) ? 'red' : 'amber',
        hurts: who ?? null,
        explanation:
          'A one-sided FX clause turns a profitable contract into a loss-maker if the currency moves against you. A 10–20% annual swing is common for emerging-market currencies.',
        suggestion: `Prices are fixed in the contract currency. If the exchange rate between the contract currency and ${who ? 'the ' + who + "'s" : 'the paying party\'s'} local currency moves by more than 5% from the rate on the Effective Date, either party may request a price review, and the parties shall share any further movement equally. Each party bears its own bank charges.`,
        confidence: 0.85,
      };
    },
  },
  {
    id: 'liability-uncapped',
    category: 'Liability',
    title: 'Unlimited liability or indemnity',
    test: (s) => {
      if (!/\b(liab|indemnif)/i.test(s)) return null;
      if (!/(unlimited|without limit(ation)?|uncapped|any and all)/i.test(s)) return null;
      if (!/indemnif/i.test(s) && !/(unlimited|without limit(?!ation\b)|uncapped|, without limitation\.?$)/i.test(s)) return null; // "any and all" or "including without limitation" without an indemnity
      if (/force majeure|beyond (its|their) reasonable control|survive/i.test(s)) return null;
      const explicit = /(unlimited|without limit(?!ation\b)|uncapped|, without limitation\.?$)/i.test(s);
      if (!explicit && /^(?:each|either) party|each of the parties|mutually/i.test(s)) return null;
      const who = subj(new RegExp(`${PARTY}\\s+shall indemnify`), s) ?? subj(new RegExp(`${PARTY}\\s+liability[^.]*unlimited`), s) ?? subj(/The ([A-Z][a-z]+)'s liability/, s) ?? (MUTUAL.test(s) ? null : actor(new RegExp(`${NAME}\\s+(?:shall|will|agrees to)\\s+(?:defend, )?indemnif`), s));
      const carveOut = /\bcaps?\b[^.]*\b(?:do(?:es)? not|shall not|will not) apply\b/i.test(s);
      return {
        severity: explicit ? 'red' : 'amber',
        hurts: MUTUAL.test(s) && !who ? 'both' : who ?? null,
        title: carveOut ? 'Some claims sit outside the liability cap' : explicit ? undefined : 'Broad indemnity: check that a liability cap applies to it',
        explanation: carveOut
          ? 'This sentence takes some claims outside the liability cap, so for those claims liability has no upper limit. Carve-outs like this are common (for example confidentiality, indemnities, wilful misconduct), but check exactly which claims are listed and that they apply to both sides.'
          : explicit
          ? 'An uncapped indemnity for "any and all" claims can exceed the total value of the contract many times over, and is often uninsurable for a small business or freelancer.'
          : 'An indemnity for "any and all" claims, losses and costs. Unless a liability cap elsewhere in the contract clearly applies to it, it can exceed the value of the contract many times over.',
        suggestion: `Each party's total aggregate liability arising out of or in connection with this Agreement shall not exceed the total fees paid or payable under this Agreement in the twelve (12) months preceding the claim, except for liability for fraud, wilful misconduct or death or personal injury caused by negligence. Indemnities apply only to third-party claims caused by the indemnifying party's breach and are subject to this cap.`,
      };
    },
  },
  {
    id: 'liability-cap-low',
    category: 'Liability',
    title: 'Very low liability cap for the other side',
    test: (s) => {
      const m = s.match(/(?:The\s+)?([A-Z][a-z]+)'s (?:total |aggregate |total aggregate )?liability[^.]*?shall not exceed ([^.;]+)/);
      if (!m) return null;
      const capped = m[1];
      const amount = m[2];
      const months = monthsIn(amount);
      const money = amount.match(/(?:EUR|USD|GBP|TRY|€|\$|£)\s?([\d,.]+)/);
      const tiny = (months.length && months[0] < 12) || (money && Number(money[1].replace(/[,.]/g, '')) < 10000);
      return {
        severity: tiny ? 'red' : 'amber',
        // A cap protects the capped party and hurts the counterparty.
        hurts: `!${capped}`,
        explanation: `The ${capped}'s liability is capped at ${amount.trim()}. ${tiny ? 'That is far below the value at stake, so a serious breach by them would leave you almost without remedy.' : 'Check that the cap is proportionate to what you could lose.'} Market practice is a mutual cap of 12 months' fees, with carve-outs for data breaches, confidentiality and wilful misconduct.`,
        suggestion: `Each party's total aggregate liability shall not exceed the fees paid or payable in the twelve (12) months preceding the claim; this cap does not apply to breaches of confidentiality or data-protection obligations, indemnities, fraud or wilful misconduct.`,
      };
    },
  },
  {
    id: 'auto-renew',
    category: 'Renewal',
    title: 'Automatic renewal with long notice window',
    test: (s) => {
      if (!/renews? automatically|automatically renew|auto-?renew|automatically (?:be )?(?:renewed|extended)|(?:renewed|extended) automatically|shall be (?:renewed|extended) for (?:an? )?(?:additional|successive|further)|for successive (?:renewal )?(?:terms|periods)/i.test(s)) return null;
      const d = noticeDays(s);
      if (!d && !/non-?renewal|not to (?:renew|extend)|\bnotice\b|elects? not/i.test(s)) {
        const multiYear = /three-year|five-year|\b[3-9]-year/i.test(s) || yearsIn(s).some((y) => y >= 3);
        return {
          severity: multiYear ? 'red' : 'amber',
          hurts: 'both',
          title: 'Automatic renewal with no stated way out',
          explanation: 'The contract renews by itself and this sentence gives no notice period for opting out, so ending it at term may need the other side\'s agreement or a breach.',
          suggestion: 'This Agreement renews automatically for successive twelve (12) month periods unless either party gives written notice of non-renewal at least thirty (30) days before the end of the then-current term.',
        };
      }
      const yrs = yearsIn(s);
      const longPeriod = /three-year|five-year|\b[3-9]-year/i.test(s) || yrs.some((y) => y >= 3);
      return {
        severity: d >= 120 || longPeriod ? 'red' : d >= 60 ? 'amber' : 'green',
        hurts: 'both',
        title: d ? `Auto-renewal with ${d}-day opt-out window` : 'Automatic renewal',
        explanation: `Missing the ${d || ''}${d ? '-day' : ''} notice deadline locks you in for another full term${longPeriod ? ' — here a multi-year term' : ''}. Put the opt-out date in your calendar the day you sign.`,
        suggestion: 'This Agreement renews automatically for successive twelve (12) month periods unless either party gives written notice of non-renewal at least thirty (30) days before the end of the then-current term. The other party shall send a renewal reminder at least sixty (60) days before that date.',
      };
    },
  },
  {
    id: 'termination-convenience',
    category: 'Termination',
    title: 'One-sided termination for convenience',
    test: (s) => {
      if (/^(?:either|any|each) party|^each of (?:the )?[A-Z]\w+ and|^the parties may|by either party/i.test(s.replace(/^\d+(\.\d+)*\s*/, ''))) {
        if (/cure|cured|remedied/i.test(s)) {
          return {
            severity: 'green',
            hurts: 'both',
            title: 'Mutual termination with cure period',
            explanation: 'Both parties may terminate for breach only after a chance to fix it — a balanced, market-standard clause.',
            suggestion: '',
          };
        }
        return mutualConvenience(s);
      }
      const strict = s.match(new RegExp(`${PARTY}\\s+may terminate[^.]*?(for convenience|at any time|for any reason|without cause)`));
      // "may terminate ... at any time for Cause" is a conditional right, not convenience.
      const m = (strict && !(CAUSE.test(s) && !/for convenience|for any reason|without cause|without any payment/i.test(s)) ? strict : null) ?? looseConvenience(s);
      if (!m) return null;
      const days = [...daysIn(s), ...monthsIn(s).map((x) => x * 30)].filter((x) => x > 0);
      const d = days.length ? Math.min(...days) : 0;
      const noPay = /without (any )?(payment|compensation)/i.test(s);
      return {
        severity: noPay || d < 30 ? 'red' : 'amber',
        hurts: `!${m[1]}`,
        title: noPay ? 'Termination at will without paying for work done' : `${m[1]} can walk away ${d ? `on ${d} days' notice` : 'at any time'}`,
        explanation: `Only the ${m[1]} can exit for convenience${d ? ` on ${d} days' notice` : ''}${noPay ? ', and work in progress would go unpaid' : ''}. Asymmetric exit rights make your investment (stock, staff, set-up work) unrecoverable.`,
        suggestion: `Either party may terminate this Agreement for convenience on ninety (90) days' written notice. On any termination, the ${m[1]} shall pay for all goods delivered and services performed up to the termination date, plus reasonable costs already committed.`,
      };
    },
  },
  {
    id: 'breach-only-exit',
    category: 'Termination',
    title: 'Your exit is limited to the other side\'s breach',
    test: (s) => {
      const m = s.match(new RegExp(`${PARTY}\\s+may terminate[^.]*?only for material breach`));
      if (!m) return null;
      const d = Math.max(0, ...daysIn(s));
      return {
        severity: d > 45 ? 'red' : 'amber',
        hurts: m[1],
        explanation: `The ${m[1]} can only leave if the other side materially breaches${d ? ` and fails to cure within ${d} days` : ''} — combined with a long auto-renewal this can trap the ${m[1]} for years.`,
        suggestion: `Either party may terminate this Agreement for material breach not cured within thirty (30) days of written notice, or for convenience on ninety (90) days' written notice.`,
      };
    },
  },
  {
    id: 'unilateral-change',
    category: 'Unilateral changes',
    title: 'Other side can change the contract unilaterally',
    test: (s) => {
      const m = s.match(new RegExp(`${PARTY}\\s+may (?:amend|modify|change|update)\\b[^.]*?(this Agreement|these terms|the terms|specifications)`));
      const silent = /continued use[^.]*constitutes acceptance/i.test(s);
      if (!m && !silent) return null;
      return {
        severity: 'red',
        hurts: m ? `!${m[1]}` : 'customer',
        explanation: 'A right to rewrite the deal by notice (or by posting on a website) means every other protection in this contract can be removed later without your signature.',
        suggestion: 'No amendment to this Agreement is effective unless it is in writing and signed by authorised representatives of both parties.',
      };
    },
  },
  {
    id: 'price-increase',
    category: 'Payment',
    title: 'Unilateral price increases',
    test: (s) => {
      const m = s.match(new RegExp(`${PARTY}\\s+may (?:increase|raise|adjust|change) (?:the )?(?:fees|prices|rates)`));
      if (!m) return null;
      const anyTime = /at any time/i.test(s);
      return {
        severity: anyTime ? 'red' : 'amber',
        hurts: `!${m[1]}`,
        explanation: `The ${m[1]} can raise prices ${anyTime ? 'at any time' : 'during the term'} with no cap, which makes your budget unpredictable.`,
        suggestion: `Fees are fixed for the initial term. Thereafter the ${m[1]} may increase fees once per year on at least sixty (60) days' written notice, by no more than 5% or the change in the consumer price index, whichever is lower.`,
      };
    },
  },
  {
    id: 'cancel-no-liability',
    category: 'Termination',
    title: 'Orders can be cancelled without liability',
    test: (s) => {
      const m = s.match(new RegExp(`${PARTY}\\s+may cancel[^.]*without (?:any )?liability`));
      if (!m) return null;
      return {
        severity: 'red',
        hurts: `!${m[1]}`,
        explanation: `The ${m[1]} can cancel confirmed orders up to shipment for free, after you have bought raw materials, produced and packed the goods.`,
        suggestion: `Confirmed Purchase Orders may only be cancelled with the other party's written consent. If the ${m[1]} cancels, it shall reimburse the costs of finished goods, work in progress and non-cancellable materials.`,
      };
    },
  },
  {
    id: 'sole-discretion-reject',
    category: 'Other',
    title: 'Rejection at sole discretion',
    test: (s) => {
      const m = s.match(new RegExp(`${PARTY}\\s+may reject[^.]*?(sole discretion|for any reason)`));
      if (!m) return null;
      return {
        severity: 'red',
        hurts: `!${m[1]}`,
        explanation: 'Rejection without objective criteria lets the other side refuse conforming goods (e.g. when market prices drop) and push return costs onto you.',
        suggestion: `The ${m[1]} may reject a shipment only if it does not conform to the agreed specifications, by written notice with evidence within fourteen (14) days of delivery. Conforming goods are deemed accepted.`,
      };
    },
  },
  {
    id: 'force-majeure-excluded',
    category: 'Liability',
    title: 'Force majeure excluded for one side',
    test: (s) => {
      if (!/force majeure shall not (excuse|apply)/i.test(s)) return null;
      const who = subj(/(?:the\s+)?([A-Z][a-z]+)'s (?:delivery )?obligations/, s);
      return {
        severity: 'red',
        hurts: who ?? 'provider',
        explanation: 'Without force majeure, strikes, port closures, pandemics or sanctions still trigger penalties against you — even though nobody could have prevented them.',
        suggestion: 'Neither party is liable for delay or failure to perform caused by events beyond its reasonable control (including natural disasters, epidemics, war, sanctions, strikes and port closures), provided it notifies the other party promptly.',
      };
    },
  },
  {
    id: 'non-compete',
    category: 'Exclusivity',
    title: 'Post-term non-compete / exclusivity',
    test: (s) => {
      const m = s.match(new RegExp(`${PARTY}\\s+shall not (?:sell|provide|offer|work|engage|compete|supply)`)) ?? looseNonCompete(s);
      if (!m) return null;
      const yrs = yearsIn(s);
      const after = /thereafter|after (this Agreement|termination|the Agreement) ends|after termination|after this Agreement/i.test(s);
      const worldwide = /worldwide|anywhere/i.test(s);
      if (!after && !worldwide && !yrs.length && !/compet|similar/i.test(s)) return null;
      return {
        severity: (after && (yrs[0] ?? 0) >= 2) || worldwide ? 'red' : 'amber',
        hurts: m[1],
        explanation: `The ${m[1]} is blocked from other business ${after ? `for ${yrs[0] ?? 'several'} year(s) after the contract ends` : 'during the term'}${worldwide ? ', worldwide' : ''}. Broad restraints are treated differently from one jurisdiction to another, but they still deter future customers and employers.`,
        suggestion: `During the term only, the ${m[1]} shall not supply the same products or services to direct competitors named in Schedule B within the Territory. This restriction ends automatically on expiry or termination.`,
      };
    },
  },
  {
    id: 'ip-preexisting',
    category: 'IP',
    title: 'Assignment of pre-existing IP / know-how',
    test: (s) => {
      if (!/(assign|vest|property of|remain[^.]*property)/i.test(s)) return null;
      // "Except for Pre-Existing Materials, Provider assigns ... the Deliverables" carves pre-existing IP OUT (Common Paper PSA 2.1).
      const pre = PRE_EXISTING.test(withoutCarveOuts(s));
      const tm = /trademark/i.test(s) && /registered by/i.test(s);
      if (!pre && !tm) return null;
      return {
        severity: 'red',
        hurts: 'provider',
        title: tm ? 'Your brand could end up owned by the other side' : 'Assignment of pre-existing IP / know-how',
        explanation: tm
          ? 'Trademarks registered by the other party that include your brand would stay with them — you could be locked out of your own brand in that market.'
          : 'Handing over your pre-existing tools, templates and know-how means you may not be able to reuse them for any future client.',
        suggestion: tm
          ? 'All trademarks incorporating the brand of the brand owner shall be registered only in the brand owner\'s name. Any registration made by the other party shall be transferred to the brand owner on request, at no cost.'
          : 'Upon full payment, the Client owns the final deliverables created specifically for it. The Contractor retains all pre-existing materials, tools, templates and know-how, and grants the Client a non-exclusive, perpetual licence to use them as incorporated in the deliverables.',
      };
    },
  },
  {
    id: 'portfolio-ban',
    category: 'IP',
    title: 'No portfolio use',
    test: (s) => {
      if (!/portfolio/i.test(s) || !/shall not|may not/i.test(s)) return null;
      return {
        severity: 'amber',
        hurts: 'provider',
        explanation: 'For freelancers and studios, showing past work is how you win the next client. A blanket ban removes that.',
        suggestion: 'The Contractor may display the deliverables in its portfolio after public release, without disclosing confidential information.',
      };
    },
  },
  {
    id: 'unlimited-revisions',
    category: 'Other',
    title: 'Unlimited revisions (scope creep)',
    test: (s) => {
      if (!/unlimited revisions/i.test(s)) return null;
      return {
        severity: 'amber',
        hurts: 'provider',
        explanation: 'With no revision limit the fixed fee can turn into unpaid work without end.',
        suggestion: 'The fee includes two (2) rounds of revisions per deliverable. Further revisions are billed at the agreed hourly rate.',
      };
    },
  },
  {
    id: 'data-any-purpose',
    category: 'Data & Privacy',
    title: 'Your data may be used for any purpose / AI training',
    test: (s) => {
      if (!/data/i.test(s) || !/(any purpose|train(ing)?|machine learning|sell)/i.test(s)) return null;
      // A clause that forbids the use is protective, not risky ("shall never use ... to train").
      // Carve-outs ("except", "unless", "other than") can re-open the use, so those still flag.
      const prohibits = /\b(shall|will|may|must)\s+(not|never)\b|\bis\s+(strictly\s+)?prohibited\b|\bunder no circumstances\b/i.test(s);
      const carveOut = /\b(except|unless|other than|save for|provided that)\b/i.test(s);
      if (prohibits && !carveOut) return null;
      return {
        severity: 'red',
        hurts: 'customer',
        explanation: 'Your business data (and possibly your customers\' personal data) could be reused, including to train AI models. "De-identified" data can often be re-identified; this may also conflict with GDPR purpose-limitation duties you owe your own customers.',
        suggestion: 'The Provider shall process Customer Data only to provide the Service and in accordance with the Customer\'s documented instructions and the Data Processing Agreement. Customer Data shall not be used to train machine-learning models without the Customer\'s prior written consent.',
      };
    },
  },
  {
    id: 'data-deletion',
    category: 'Data & Privacy',
    title: 'Data deleted without export window',
    test: (s) => {
      if (!/delete/i.test(s) || !/data/i.test(s) || /export/i.test(s)) return null;
      const d = Math.max(0, ...daysIn(s));
      if (d >= 30) return null;
      return {
        severity: 'red',
        hurts: 'customer',
        explanation: `Deletion within ${d || 'a few'} days and no right to export means you could lose your records (including ones you must keep for tax purposes).`,
        suggestion: 'For sixty (60) days after termination the Customer may export all Customer Data in a common machine-readable format; the Provider shall then delete it and confirm deletion in writing.',
      };
    },
  },
  {
    id: 'suspend-no-notice',
    category: 'Termination',
    title: 'Suspension without notice',
    test: (s) => {
      if (!/suspend/i.test(s) || !/without (prior )?notice|immediately/i.test(s)) return null;
      if (/suspends? its business|ceases? (?:to )?(?:do|conduct)/i.test(s)) return null;
      return {
        severity: 'amber',
        hurts: 'customer',
        explanation: 'A mere suspicion lets the provider switch off a service you depend on, with no warning.',
        suggestion: 'The Provider may suspend the Service only to prevent imminent harm to the Service or other customers, limited to the affected part, with prompt written notice and restoration once the issue is resolved.',
      };
    },
  },
  {
    id: 'no-refund',
    category: 'Payment',
    title: 'Prepaid fees non-refundable',
    test: (s) => {
      if (!/non-refundable|no refund/i.test(s)) return null;
      return {
        severity: 'amber',
        hurts: 'customer',
        explanation: 'Even if the provider terminates early or fails to deliver, you would not get prepaid fees back.',
        suggestion: 'If this Agreement is terminated by the Provider for convenience or by the Customer for the Provider\'s breach, the Provider shall refund prepaid fees for the remaining term on a pro-rata basis.',
      };
    },
  },
  {
    id: 'confidential-perpetual',
    category: 'Other',
    title: 'One-way, perpetual confidentiality',
    test: (s) => {
      if (!/confidential/i.test(s)) return null;
      if (/each party|mutual|both parties/i.test(s)) {
        return {
          severity: 'green',
          hurts: 'both',
          title: 'Mutual confidentiality',
          explanation: 'Both parties protect each other\'s information — balanced and market standard.',
          suggestion: '',
        };
      }
      if (!/perpetuity|perpetual|indefinitely/i.test(s)) return null;
      return {
        severity: 'amber',
        hurts: subj(new RegExp(`${PARTY}\\s+shall keep`), s) ?? null,
        explanation: 'Only one side is bound, forever, with no standard exceptions (public information, prior knowledge, legal orders).',
        suggestion: 'Each party shall keep the other party\'s Confidential Information confidential for three (3) years after termination, excluding information that is public, already known, independently developed or required to be disclosed by law.',
      };
    },
  },
  {
    id: 'service-credits',
    category: 'Other',
    title: 'Service levels with credits',
    test: (s) => {
      if (!/service credits?/i.test(s)) return null;
      return { severity: 'green', hurts: 'both', explanation: 'A measurable uptime commitment with service credits gives you a concrete remedy for outages.', suggestion: '' };
    },
  },
  {
    id: 'renewal-option',
    category: 'Renewal',
    title: 'One side can extend the contract on its own',
    test: (s) => {
      const m = s.match(new RegExp(`${NAME}\\s+(?:shall have|has|will have|may exercise)\\s+(?:the\\s+)?(?:right|option)\\s+to\\s+(?:renew|extend)`)) ?? s.match(new RegExp(`${NAME}\\s+may\\s+(?:renew|extend)\\s+(?:this|the)\\s+(?:Agreement|term)`, ''));
      if (!m || NOT_A_PARTY.test(m[1])) return null;
      if (/mutual(?:ly)?|both parties|consent of|agree(?:d|ment of)|by amendment/i.test(s)) return null;
      const holder = m[1];
      return {
        severity: 'amber',
        hurts: `!${holder}`,
        explanation: `Only the ${holder} decides whether the contract continues. The other side has to stay available on the same terms without knowing whether it will be renewed.`,
        suggestion: `Any renewal requires the written agreement of both parties at least sixty (60) days before the end of the then-current term, including any adjustment of prices.`,
        confidence: 0.75,
      };
    },
  },
  {
    id: 'damages-exclusion',
    category: 'Liability',
    title: 'Lost profits and indirect losses excluded',
    test: (s) => {
      if (!/\b(?:liab|liable|damages)\b/i.test(s)) return null;
      if (!/(consequential|indirect|incidental|special|punitive)[^.]{0,80}damages|lost profits|loss of (?:profits?|revenues?|business)/i.test(s)) return null;
      if (!/\b(?:no|not|never|neither|nor|exclud\w*|waive\w*|disclaim\w*)\b/i.test(s)) return null;
      const mutual = MUTUAL.test(s);
      const who = mutual ? null : actor(new RegExp(`(?:in no event shall|nor shall|under no circumstances shall)\\s+${NAME}`, 'i'), s) ?? actor(new RegExp(`${NAME}\\s+(?:shall|will)\\s+(?:not|have no|in no event)\\b`), s);
      return {
        severity: 'amber',
        hurts: mutual ? 'both' : who ? `!${who}` : null,
        title: mutual ? 'Lost profits and indirect losses excluded for both sides' : who ? `${who} excludes lost profits and indirect losses` : undefined,
        explanation: `${mutual ? 'Neither side' : who ? `The ${who}` : 'One side'} can be made to pay for lost profits, lost business or other indirect losses${mutual ? '' : ' (only the protected side benefits)'}. For a distributor, reseller or anyone who builds a business on the deal, lost profit is often the main loss. Check what is carved out (confidentiality, IP infringement, indemnities, wilful misconduct).`,
        suggestion: 'Neither party shall be liable for indirect or consequential damages, except that this exclusion does not apply to breaches of confidentiality, infringement of the other party\'s intellectual property, indemnification obligations, or fraud, gross negligence or wilful misconduct.',
        confidence: 0.8,
      };
    },
  },
  {
    id: 'liability-cap',
    category: 'Liability',
    title: 'Liability capped',
    test: (s) => {
      if (/(?:The\s+)?([A-Z][a-z]+)'s (?:total |aggregate |total aggregate )?liability[^.]*?shall not exceed/.test(s)) return null; // handled by liability-cap-low
      const m = s.match(/\bliab(?:ility|le)\b[^.]{0,160}?(?:shall not exceed|shall in no event exceed|not to exceed|(?:shall be |is )?limited to|in excess of|greater than|exceed(?:ing)?)\s+([^.;]{3,140})/i);
      if (!m || /consequential|indirect|incidental/i.test(m[1]) && !/amount|fees|paid|\$|USD|EUR|%/i.test(m[1])) return null;
      if (!/amount|fees|paid|payable|received|\$|USD|EUR|€|£|%|price|value|insurance/i.test(m[1])) return null;
      const mutual = MUTUAL.test(s);
      const who = mutual ? null : actor(new RegExp(`${NAME}(?:'s|s')\\s+(?:total |aggregate |entire |maximum |cumulative )*liability`), s) ?? actor(new RegExp(`(?:in no event shall|nor shall)\\s+${NAME}\\s+be liable`, 'i'), s);
      const amount = m[1].trim().replace(/\s+/g, ' ').slice(0, 120);
      return {
        severity: 'amber',
        hurts: mutual ? 'both' : who ? `!${who}` : null,
        title: mutual ? 'Liability capped for both sides' : who ? `${who}'s liability is capped` : undefined,
        explanation: `${mutual ? 'Each side\'s' : who ? `The ${who}'s` : 'Liability'} liability is limited to ${amount}. Check that the cap is proportionate to what you could lose, and that confidentiality, data, IP and indemnity claims sit outside it. A common middle ground is a mutual cap of 12 months' fees with those carve-outs.`,
        suggestion: 'Each party\'s total aggregate liability shall not exceed the fees paid or payable in the twelve (12) months preceding the claim; this cap does not apply to breaches of confidentiality or data-protection obligations, indemnities, fraud or wilful misconduct.',
        confidence: 0.8,
      };
    },
  },
  {
    id: 'exclusive-remedy',
    category: 'Liability',
    title: 'Your remedies are limited',
    test: (s) => {
      if (!/(?:sole|exclusive) (?:and exclusive )?remed(?:y|ies)|remed(?:y|ies) (?:shall be |are |is )?limited to/i.test(s)) return null;
      if (/injunct|equitable/i.test(s)) return null; // "not an exclusive remedy" for injunctive relief is protective
      const who = actor(new RegExp(`${NAME}(?:'s|s')\\s+(?:sole and )?(?:sole|exclusive) (?:and exclusive )?remed`), s);
      return {
        severity: 'amber',
        hurts: who ?? null,
        explanation: `${who ? `The ${who}'s` : 'One side\'s'} remedy is limited to a fixed fix (for example repair, replacement or a refund). If the problem keeps happening or causes knock-on losses, there may be nothing more to claim.`,
        suggestion: 'If repair or replacement does not remedy the defect within thirty (30) days, the buyer may terminate the affected order and claim a refund and its reasonable direct damages, subject to the agreed liability cap.',
        confidence: 0.75,
      };
    },
  },
  {
    id: 'exclusivity',
    category: 'Exclusivity',
    title: 'Exclusivity',
    test: (s) => {
      const t = s.replace(/non-?exclusive(?:ly)?/gi, '');
      if (/not to appoint (?:any )?(?:other|additional) (?:distributors|resellers|agents|licensees)|shall be the only (?:distributor|reseller|supplier|provider|agent|licensee)/i.test(t)) {
        return {
          severity: 'amber',
          hurts: null,
          explanation: 'One side may not appoint anyone else in this area. Exclusivity without performance conditions can leave a whole market tied to one partner.',
          suggestion: 'Exclusivity applies only within the Territory and for the initial term, and lapses automatically (the appointment becomes non-exclusive) if the minimum annual targets in Schedule B are not met.',
          confidence: 0.75,
        };
      }
      if (!/\bexclusive(?:ly)?\b(?!\s+(?:jurisdiction|remed|venue|forum|courts?|property|right,? title|ownership|owner|licensee of the|and sole remedy))/i.test(t)) return null;
      if (!/(?:grant|appoint)\w*[^.]{0,80}\bexclusive\b|exclusive (?:right to (?:sell|distribute|market|resell|supply|provide|represent)|distributor|reseller|agent|provider|supplier|licen[cs]e\b|basis|partner|marketing|dealer|sponsor|source)|shall be the (?:sole and )?exclusive/i.test(t)) return null;
      if (/remed|jurisdiction/i.test(s)) return null;
      const grantor = actor(new RegExp(`${NAME}\\s+(?:hereby\\s+)?(?:grants|appoints)`), s);
      const holder = grantor ? null : actor(new RegExp(`${NAME}\\s+(?:shall|will)\\s+(?:be|have)\\s+the\\s+(?:sole and )?exclusive`), s);
      const conditional = /minimum|target|quota|subject to (?:the )?(?:achievement|meeting)/i.test(s);
      return {
        severity: 'amber',
        hurts: grantor ?? (holder ? `!${holder}` : null),
        explanation: `Exclusivity stops ${grantor ? `the ${grantor}` : holder ? `the other side of the ${holder}` : 'one side'} from working with anyone else in this area${conditional ? '; here it is tied to targets, which is the usual safeguard' : ', and nothing in this sentence makes it depend on performance'}. If the exclusive partner underperforms, the whole market can be stuck with them.`,
        suggestion: 'Exclusivity applies only within the Territory and for the initial term, and lapses automatically (the appointment becomes non-exclusive) if the minimum annual targets in Schedule B are not met.',
        confidence: 0.75,
      };
    },
  },
  {
    id: 'ip-assignment',
    category: 'IP',
    title: 'Intellectual property is assigned to the other side',
    test: (s) => {
      if (PRE_EXISTING.test(withoutCarveOuts(s))) return null; // ip-preexisting covers these
      const assigns = /\b(?:hereby (?:irrevocably )?(?:assigns?|transfers?)|assigns (?:all|its entire|the entire)\b|(?:shall|will) (?:promptly )?assigns?|agrees? to assign|does hereby assign|(?:will|shall) be assigned)\b[^.]*\b(?:right,? title and interest|intellectual property|inventions?|work product|copyrights?|patents?|deliverables?|materials)/i.test(s);
      const hire = /works? (?:made )?for hire/i.test(s);
      const owns = /\b(?:shall|will) own (?:and retain )?(?:all|the entire) right,? title and interest|(?:fully |exclusively )?vested in\b/i.test(s) && /(intellectual property|inventions?|work product|deliverables?|materials|developments|improvements?|results|data|patents?|copyrights?)/i.test(s) || /\bshall (?:be|become|vest in) (?:and remain )?(?:the )?(?:sole and )?(?:exclusive )?(?:property|owner)/i.test(s) && /(intellectual property|inventions?|work product|deliverables?|materials|developments|results|data)/i.test(s);
      if (!assigns && !hire && !owns) return null;
      const assignor = actor(new RegExp(`${NAME}\\s+(?:hereby |does hereby |shall |agrees to |will )?(?:irrevocably )?(?:assigns?|transfers?)`), s);
      return {
        severity: 'amber',
        hurts: assignor ?? null,
        title: assignor ? `${assignor} assigns the IP in what it creates` : undefined,
        explanation: `${assignor ? `The ${assignor}` : 'One side'} hands over ownership of what is created${hire ? ' (as "work made for hire")' : ''}. That is normal for paid custom work, but check that it only covers deliverables made for this contract, only takes effect on payment, and leaves general tools and know-how with the creator.`,
        suggestion: 'On full payment, the client owns the deliverables created specifically for it under this Agreement. Each party keeps its pre-existing materials and general know-how, and grants the other a non-exclusive licence to use them as incorporated in the deliverables.',
        confidence: 0.8,
      };
    },
  },
  {
    id: 'no-challenge',
    category: 'IP',
    title: 'You give up the right to challenge their IP',
    test: (s) => {
      const challenge = /\b(?:not|never)\b[^.]{0,100}\b(?:contest|challenge|dispute|attack|oppose)\b[^.]{0,140}\b(?:validity|ownership|title|rights?|registration)/i.test(s);
      const noSue = /covenants? not to sue|not to (?:assert|bring|institute) any (?:claim|action|suit)|undertakes? not to assert/i.test(s);
      if (!challenge && !noSue) return null;
      const who = actor(new RegExp(`${NAME}\\s+(?:shall|will|agrees?|covenants?|undertakes?)`), s);
      return {
        severity: 'amber',
        hurts: who ?? null,
        title: noSue ? 'Promise not to sue' : undefined,
        explanation: `${who ? `The ${who}` : 'One side'} promises not to ${noSue ? 'bring claims it might otherwise have' : 'question the other side\'s IP, even if it later turns out to be weak or not theirs'}. That can block a defence you would need if a dispute comes up.`,
        suggestion: 'Nothing in this Agreement prevents either party from challenging the validity or ownership of any intellectual property in proceedings brought against it, or from asserting any defence available by law.',
        confidence: 0.75,
      };
    },
  },
  {
    id: 'change-of-control',
    category: 'Termination',
    title: 'Change of control can end or block the contract',
    test: (s) => {
      if (!/change (?:of|in) (?:the )?(?:control|ownership|management)|merger|acquisition|sale of (?:all or )?substantially all/i.test(s)) return null;
      if (/"change (?:of|in) control"\s+(?:means|shall mean)/i.test(s)) return null; // a definition
      if (!/terminat|consent|assign|deemed|transfer/i.test(s)) return null;
      const free = /without (?:the )?(?:need for )?(?:any )?(?:prior )?(?:written )?consent/i.test(s) && !/not/i.test(s.split(/without/i)[0].slice(-40));
      return {
        severity: free ? 'green' : 'amber',
        hurts: 'both',
        title: free ? 'Contract can follow a merger or sale without consent' : undefined,
        explanation: free
          ? 'The contract can be transferred with a merger or sale of the business without the other side\'s consent.'
          : 'If a party is sold, merges or changes owners, the other side may be able to end the contract or refuse the transfer. That can lower the value of a business whose key customer or supplier contract is at stake.',
        suggestion: free ? '' : 'Either party may assign this Agreement without consent to a successor in a merger, acquisition or sale of all or substantially all of its assets, provided the successor is not a direct competitor of the other party and assumes this Agreement in writing.',
        confidence: 0.75,
      };
    },
  },
  {
    id: 'minimum-commitment',
    category: 'Payment',
    title: 'Minimum purchase or sales commitment',
    test: (s) => {
      if (!/\bminimum (?:annual |quarterly |monthly |yearly )?(?:purchase|order|quantit|volume|amount|commitment|sales|fee|revenue|guarantee|payment|royalt|number)|\bminimum (?:performance|purchasing|purchase) (?:goals|requirements|targets)|\b(?:sales?|purchase|revenue) (?:targets?|quotas?)\b|\btarget volume\b|\b(?:purchase|order|sales) volume[^.]{0,60}not (?:be )?less than|\bshall (?:purchase|order|buy) (?:at least|a minimum|no less than)|\bminimum of [\d,$]/i.test(s)) return null;
      const buyer = actor(new RegExp(`${NAME}\\s+(?:shall|will|agrees? to|must)\\s+(?:purchase|order|buy|pay|satisfy|achieve|meet|sell|provide)`), s);
      return {
        severity: 'amber',
        hurts: buyer ?? null,
        explanation: `${buyer ? `The ${buyer}` : 'One side'} commits to a minimum that is owed even if demand drops. Check what happens on a shortfall: paying the difference, losing exclusivity or losing the contract.`,
        suggestion: 'Minimum targets for the first contract year are good-faith forecasts. If a later annual target is missed, the only consequence is that the other party may convert any exclusivity to non-exclusive on sixty (60) days\' written notice.',
        confidence: 0.75,
      };
    },
  },
  {
    id: 'most-favoured',
    category: 'Payment',
    title: 'Most-favoured-customer clause',
    test: (s) => {
      if (!/most favou?red|no less favou?rable|(?:terms|prices?|pricing|rates?) (?:at least )?as favou?rable as|lowest (?:price|rate)s? (?:offered|charged|given)/i.test(s)) return null;
      return {
        severity: 'amber',
        hurts: 'provider',
        explanation: 'A most-favoured-customer promise means any better deal you give anyone else must also be given here. It limits your pricing freedom with every other customer.',
        suggestion: 'This most-favoured-customer commitment applies only to customers buying comparable volumes on comparable terms, and only for twelve (12) months from the Effective Date.',
        confidence: 0.75,
      };
    },
  },
  {
    id: 'no-solicit-customers',
    category: 'Exclusivity',
    title: 'No dealing with their customers',
    test: (s) => {
      if (!/\b(?:not|never)\b[^.]{0,80}\b(?:solicit|market (?:any )?(?:services|products) to|sell (?:directly )?to|approach|contact)\b[^.]{0,80}\b(?:customers?|clients?|accounts?)\b/i.test(s)) return null;
      const who = actor(new RegExp(`${NAME}\\s+(?:shall|will|agrees?)`), s);
      return {
        severity: 'amber',
        hurts: who ?? null,
        explanation: `${who ? `The ${who}` : 'One side'} may not deal with the other side's customers${/thereafter|after/i.test(s) ? ', even after the contract ends' : ''}. Check how "customer" is defined and that you keep the customers you had before.`,
        suggestion: 'This restriction applies only during the term, only to customers introduced by the other party under this Agreement, and does not cover customers with whom a party had a relationship before the Effective Date or general advertising.',
        confidence: 0.75,
      };
    },
  },
  {
    id: 'governing-law',
    category: 'Jurisdiction',
    title: 'Foreign law and exclusive courts',
    test: (s) => {
      const m = s.match(/governed by (?:and construed in accordance with )?the laws? of (?:the )?([A-Z][A-Za-z ]+?)(?:,|;|\.| and)/);
      if (!m) return null;
      const exclusive = /exclusive jurisdiction/i.test(s);
      return {
        severity: exclusive ? 'amber' : 'green',
        hurts: 'both',
        title: `Governed by the laws of ${m[1].trim()}${exclusive ? ' — exclusive courts' : ''}`,
        explanation: `If ${m[1].trim()} is not your home jurisdiction, any dispute means foreign lawyers, travel and a foreign-language process. For cross-border deals, neutral arbitration (e.g. ICC or UNCITRAL rules) is usually easier to enforce abroad thanks to the New York Convention.`,
        suggestion: exclusive
          ? 'Any dispute shall be finally resolved by arbitration under the ICC Rules by a sole arbitrator, seated in a neutral city agreed by the parties, in English. Either party may seek urgent interim relief from any competent court.'
          : '',
        confidence: 0.7,
      };
    },
  },
];

function resolveSide(hurts: Hit['hurts'], ctx: RuleContext): Side | 'both' | null {
  if (hurts === null || hurts === 'both' || hurts === 'provider' || hurts === 'customer') return hurts;
  const negate = hurts.startsWith('!');
  const name = negate ? hurts.slice(1) : hurts;
  const party = ctx.parties.find((p) => p.name.toLowerCase() === name.toLowerCase());
  const side = party?.side ?? sideOf(name);
  if (!side) return null;
  if (!negate) return side;
  return side === 'provider' ? 'customer' : 'provider';
}

/** "No Consequential Damages." / "(b) Patents Subject to Exclusive Licenses." are section titles, not obligations. */
export function isHeading(sentence: string): boolean {
  const words = sentence.replace(/^\(?[a-z0-9]{1,4}[.)]\s*/i, '').match(/[A-Za-z']+/g) ?? [];
  return words.length <= 6 && !/\b(?:shall|will|may|must|is|are|be|agrees?|pay|terminate)\b/i.test(sentence);
}

export function runRules(clauses: Clause[], ctx: RuleContext): Finding[] {
  const findings: Finding[] = [];
  for (const clause of clauses) {
    if (clause.id === '0') continue; // preamble
    for (const sentence of splitSentences(clause.text)) {
      for (const rule of RULES) {
        // The same rule may fire on up to three different sentences of one clause (e.g. a cap and a separate exclusion
        // in one liability clause); repeated green notes are dropped.
        const count = findings.filter((f) => f.clauseId === clause.id && f.ruleId === rule.id).length;
        if (count >= 3) continue;
        if (isHeading(sentence)) continue;
        const hit = rule.test(sentence, ctx);
        if (!hit || (count >= 1 && hit.severity === 'green')) continue;
        const side = resolveSide(hit.hurts, ctx);
        let severity = hit.severity;
        let favours: Finding['favours'] = 'neutral';
        let title = hit.title ?? rule.title;
        let suggestion = hit.suggestion;
        if (ctx.you?.side && (side === 'provider' || side === 'customer')) {
          if (side === ctx.you.side) {
            favours = severity === 'green' ? 'neutral' : 'them';
          } else if (severity !== 'green') {
            favours = 'you';
            severity = 'green';
            title = `In your favour: ${title.charAt(0).toLowerCase()}${title.slice(1)}`;
            suggestion = '';
          }
        }
        findings.push({
          id: `f${findings.length + 1}`, // per-scan ids: the same contract always gets the same ids
          ruleId: rule.id,
          source: 'rule',
          clauseId: clause.id,
          category: rule.category,
          severity,
          title,
          quote: sentence,
          explanation: hit.explanation,
          suggestion,
          confidence: hit.confidence ?? 0.9,
          verified: true,
          favours,
          hurts: side,
        });
      }
    }
  }
  return findings;
}

export function makeContext(parties: Party[], you: Party | null): RuleContext {
  const other = you ? parties.find((p) => p.name !== you.name && p.side !== you.side) ?? null : null;
  return { parties, you, other };
}

