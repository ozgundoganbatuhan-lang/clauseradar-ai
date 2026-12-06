import type { Spot } from './spotter';
import { DROPPED, LOW_CONFIDENCE } from './spot-eval';
import { SPOT_RULES } from './spotter';
import type { TaxNote } from './tax';
import type { Clause, Finding } from './types';

/**
 * Coverage map: per contract, what the engine looked for and found, what it looked for and did not find, and what
 * it never looks at. The last list is the honest part: a clean report says nothing about those topics.
 */
export type Basis = 'cuad' | 'rules' | 'spotter' | 'spotter-low' | 'experimental';

export interface CheckedTopic {
  topic: string;
  basis: Basis;
  /** Clause ids where it fired (empty = checked, nothing found). */
  hits: string[];
}

export interface BlindSpot {
  topic: string;
  why: string;
  /** Clause ids where the contract seems to talk about it (keyword match only). */
  mentionedIn: string[];
  /** citations.json topic keys relevant to this blind spot (shown as "Relevant law", if any). */
  law?: string[];
}

export interface CoverageMap {
  checked: CheckedTopic[];
  notChecked: BlindSpot[];
  /** Schedules / exhibits / annexes the text refers to: if they were not in the uploaded text, nothing in them was read. */
  references: string[];
}

const CORE: { topic: string; basis: Basis; rules: string[] }[] = [
  { topic: 'Liability cap and exclusions', basis: 'cuad', rules: ['liability-uncapped', 'liability-cap-low', 'damages-exclusion', 'liability-cap', 'exclusive-remedy'] },
  { topic: 'Penalties / liquidated damages', basis: 'cuad', rules: ['ld-uncapped'] },
  { topic: 'Termination rights', basis: 'cuad', rules: ['termination-convenience', 'breach-only-exit', 'cancel-no-liability', 'suspend-no-notice'] },
  { topic: 'Renewal and notice periods', basis: 'cuad', rules: ['auto-renew', 'renewal-option'] },
  { topic: 'Non-compete, exclusivity, no-solicit of customers', basis: 'cuad', rules: ['non-compete', 'exclusivity', 'no-solicit-customers', 'portfolio-ban'] },
  { topic: 'IP ownership, assignment, no-challenge', basis: 'cuad', rules: ['ip-preexisting', 'ip-assignment', 'no-challenge'] },
  { topic: 'Change of control', basis: 'cuad', rules: ['change-of-control'] },
  { topic: 'Minimum commitment', basis: 'cuad', rules: ['minimum-commitment'] },
  { topic: 'Most-favoured customer', basis: 'cuad', rules: ['most-favoured'] },
  { topic: 'Payment terms, late interest, refunds', basis: 'rules', rules: ['payment-term', 'late-interest', 'no-refund'] },
  { topic: 'Currency risk', basis: 'rules', rules: ['fx-borne'] },
  { topic: 'One-sided changes and price increases', basis: 'rules', rules: ['unilateral-change', 'price-increase', 'sole-discretion-reject'] },
  { topic: 'Force majeure', basis: 'rules', rules: ['force-majeure-excluded'] },
  { topic: 'Data use and deletion', basis: 'rules', rules: ['data-any-purpose', 'data-deletion'] },
  { topic: 'Confidentiality duration', basis: 'rules', rules: ['confidential-perpetual'] },
  { topic: 'Service credits', basis: 'rules', rules: ['service-credits'] },
  { topic: 'Unlimited revisions (scope creep)', basis: 'rules', rules: ['unlimited-revisions'] },
  { topic: 'Governing law and courts', basis: 'rules', rules: ['governing-law'] },
];

const TAX: { topic: string; rules: TaxNote['ruleId'][] }[] = [
  { topic: 'Withholding tax / gross-up', rules: ['tax-withholding', 'tax-withholding-grossup'] },
  { topic: 'VAT / sales tax allocation', rules: ['tax-indirect'] },
  { topic: 'Tax indemnity', rules: ['tax-indemnity'] },
  { topic: 'Price inclusive / exclusive of tax', rules: ['tax-price-basis', 'tax-price-basis-conflict'] },
];

const BLIND: { topic: string; why: string; re: RegExp | null; law?: string[] }[] = [
  { topic: 'How the governing law treats each clause (mandatory rules, implied terms)', why: 'Rules read wording, not the law of your country: mandatory rules or implied terms can change what a clause means without anything in the text saying so.', re: null },
  { topic: 'Indemnities (scope, defence of claims, procedure)', why: 'No rule reads indemnity clauses beyond the tax indemnity check.', re: /\bindemnif|\bhold harmless\b/i },
  { topic: 'Warranty content (what is promised, disclaimers)', why: 'The spotter finds warranty periods only, not what the warranty covers or disclaims.', re: /\bwarrant(?:y|ies|s that)\b|\bas is\b|\bdisclaim/i },
  { topic: 'Data-protection terms (GDPR Art. 28 processor terms, transfers)', why: 'Only "use data for any purpose" and deletion are checked, not a full processing agreement.', re: /\bpersonal data\b|\bdata protection\b|\bGDPR\b|\bprocessor\b|\bdata subject/i, law: ['personal-data-processing'] },
  { topic: 'Arbitration and dispute procedure', why: 'Governing law and exclusive courts are flagged; arbitration rules, seat, costs and escalation steps are not read.', re: /\barbitrat|\bmediat|\bdispute resolution\b/i },
  { topic: 'Sanctions, export control, anti-bribery', why: 'Not checked at all.', re: /\bexport control|\bsanction|\bembargo|\bbrib|\bcorrupt|\bFCPA\b|\bOFAC\b/i },
  { topic: 'Employment / worker status', why: 'Whether a contractor could be treated as an employee is a legal test on facts, not wording.', re: /\bindependent contractor\b|\bemployee\b|\bemployment\b|\bworker\b/i },
  { topic: 'Competition-law limits on restrictions', why: 'Exclusivity and non-competes are flagged as commercial risks; how competition law treats them (e.g. EU block exemptions, resale price rules) is not assessed; any competition-law references shown on a card are pointers only.', re: /\bexclusiv|\bnon-?compet|\bresale price|\bterritor/i },
  { topic: 'Consumer and sector regulation (health, finance, telecoms)', why: 'The engine assumes a business-to-business contract.', re: /\bconsumer\b|\bFDA\b|\bFINRA\b|\bregulator(?:y)?\b|\blicensed (?:health|insurance)/i },
  { topic: 'Other tax issues (stamp duty, permanent establishment, transfer pricing)', why: 'Only four experimental tax patterns run.', re: /\bstamp dut|\bpermanent establishment\b|\btransfer pricing\b/i },
  { topic: 'Signatures, authority and formalities', why: 'Who signed, and whether they could bind the company, is not checked.', re: /\bauthori[sz]ed (?:representative|signator)|\bin witness whereof\b|\bsignature/i },
  { topic: 'Other CUAD clause types: affiliate licences, irrevocable or non-transferable licences, price restrictions, revenue sharing, unlimited-use licences, competitive-restriction exceptions', why: 'Not covered by any rule (8 of CUAD\'s 41 categories; 5 more are just the document name, dates and parties).', re: /\baffiliates?\b.{0,40}\blicen|\birrevocable\b|\bnon-?transferable\b|\brevenue shar|\bprofit shar|\broyalt/i },
  { topic: 'Volume restrictions and third-party beneficiaries', why: 'Rules were written and tested but found none of the expert-marked clauses in the held-out CUAD test, so they were dropped.', re: /\bnot (?:to )?exceed\b.{0,60}\b(?:units|quantit|users|copies)|\bthird[- ]party beneficiar/i },
];

export function coverage(clauses: Clause[], findings: Finding[], spots: Spot[], tax: TaxNote[]): CoverageMap {
  const fired = (ids: string[], items: { ruleId?: string; clauseId: string; severity?: string }[]) =>
    [...new Set(items.filter((f) => f.ruleId && ids.includes(f.ruleId)).map((f) => f.clauseId))];
  const checked: CheckedTopic[] = [
    ...CORE.map((t) => ({ topic: t.topic, basis: t.basis, hits: fired(t.rules, findings) })),
    ...SPOT_RULES.filter((r) => !DROPPED.has(r.cuad)).map((r) => ({
      topic: r.cuad.replace('Ip', 'IP').replace('Rofr/Rofo/Rofn', 'Right of first refusal / offer / negotiation'),
      basis: (LOW_CONFIDENCE.has(r.cuad) ? 'spotter-low' : 'spotter') as Basis,
      hits: fired([r.id], spots),
    })),
    ...TAX.map((t) => ({ topic: t.topic, basis: 'experimental' as Basis, hits: fired(t.rules, tax) })),
  ];
  const body = clauses.filter((c) => c.id !== '0');
  const notChecked = BLIND.map((b) => ({
    topic: b.topic,
    why: b.why,
    mentionedIn: b.re ? body.filter((c) => b.re!.test(c.text)).map((c) => c.id).slice(0, 6) : [],
    law: b.law && b.re && body.some((c) => b.re!.test(c.text)) ? b.law : undefined,
  }));
  const refs = new Set<string>();
  for (const c of clauses) for (const m of c.text.matchAll(/\b(Schedule|Exhibit|Annex|Appendix|Attachment|Statement of Work|SOW|Order Form)\s*([A-Z0-9]{1,3}(?:\.\d)?)?\b/g)) {
    const k = m[1] === 'SOW' || m[1] === 'Statement of Work' || m[1] === 'Order Form' ? m[1].replace('SOW', 'Statement of Work') : m[2] ? `${m[1]} ${m[2]}` : '';
    if (k) refs.add(k);
  }
  return { checked, notChecked, references: [...refs].slice(0, 12) };
}
