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
  const re = /(?:\((\d{1,2})\)|\b(\d{1,2})\b)\s*months?\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) out.push(Number(m[1] ?? m[2]));
  return out;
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

export const RULES: Rule[] = [
  {
    id: 'ld-uncapped',
    category: 'Penalties',
    title: 'Uncapped penalty / liquidated damages',
    test: (s) => {
      if (!/\b(liquidated damages|penalty|penalties)\b/i.test(s)) return null;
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
          ' Courts in many countries reduce or refuse "penalties" that are not a genuine pre-estimate of loss, but relying on that is slow and costly.',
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
            : `${d} days of credit means you finance the counterparty's working capital${discretion ? ', and the clock only starts when they "approve" at their sole discretion — so it may never start' : ''}. The EU Late Payment Directive treats terms over 60 days between businesses as presumptively unfair unless expressly agreed and not grossly unfair.`,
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
          explanation: 'Without late-payment interest there is no incentive to pay on time; statutory interest may also be excluded by this wording.',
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
      const who = subj(new RegExp(`${PARTY}\\s+shall indemnify`), s) ?? subj(new RegExp(`${PARTY}\\s+liability[^.]*unlimited`), s) ?? subj(/The ([A-Z][a-z]+)'s liability/, s);
      return {
        severity: 'red',
        hurts: who ?? null,
        explanation:
          'An uncapped indemnity for "any and all" claims can exceed the total value of the contract many times over, and is often uninsurable for a small business or freelancer.',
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
      if (!/renews? automatically|automatically renew|auto-?renew/i.test(s)) return null;
      const days = daysIn(s);
      const d = days.length ? Math.max(...days) : 0;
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
      if (/^either party/i.test(s.replace(/^\d+(\.\d+)*\s*/, ''))) {
        if (/cure|cured|remedied/i.test(s)) {
          return {
            severity: 'green',
            hurts: 'both',
            title: 'Mutual termination with cure period',
            explanation: 'Both parties may terminate for breach only after a chance to fix it — a balanced, market-standard clause.',
            suggestion: '',
          };
        }
        return null;
      }
      const m = s.match(new RegExp(`${PARTY}\\s+may terminate[^.]*?(for convenience|at any time|for any reason|without cause)`));
      if (!m) return null;
      const days = daysIn(s);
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
      const m = s.match(new RegExp(`${PARTY}\\s+shall not (?:sell|provide|offer|work|engage|compete|supply)`));
      if (!m) return null;
      const yrs = yearsIn(s);
      const after = /thereafter|after (this Agreement|termination|the Agreement) ends|after termination|after this Agreement/i.test(s);
      const worldwide = /worldwide|anywhere/i.test(s);
      if (!after && !worldwide && !yrs.length) return null;
      return {
        severity: (after && (yrs[0] ?? 0) >= 2) || worldwide ? 'red' : 'amber',
        hurts: m[1],
        explanation: `The ${m[1]} is blocked from other business ${after ? `for ${yrs[0] ?? 'several'} year(s) after the contract ends` : 'during the term'}${worldwide ? ', worldwide' : ''}. Broad restraints may be unenforceable in some jurisdictions, but they still deter future customers and employers.`,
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
      const pre = /(pre-existing|background|know-how|tools|templates)/i.test(s);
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

export function runRules(clauses: Clause[], ctx: RuleContext): Finding[] {
  const findings: Finding[] = [];
  for (const clause of clauses) {
    if (clause.id === '0') continue; // preamble
    const seen = new Set<string>();
    for (const sentence of splitSentences(clause.text)) {
      for (const rule of RULES) {
        if (seen.has(rule.id)) continue;
        const hit = rule.test(sentence, ctx);
        if (!hit) continue;
        seen.add(rule.id);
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

