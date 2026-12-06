import raw from './citations.generated.json';
import type { Clause } from './types';

/**
 * "Relevant law to check" lines. The data comes ONLY from docs/legal/citations.json, written and checked by a separate
 * legal research pass and copied here at build time by scripts/copy-citations.mjs. Nothing in this file is a
 * citation: it filters (confidence, link, status, jurisdiction) and routes entries to findings.
 */
export interface Citation {
  rule_or_topic: string;
  instrument: string;
  article: string;
  why: string;
  scope: string;
  url: string;
  verified_on: string;
  confidence: string;
  jurisdiction?: string;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

/** Never shown, per the legal review: drafts, rules not in force or vacated, replaced instruments, B2C-only notes. */
const EXCLUDED = /NOT IN FORCE|\bvacated\b|\bProposal for a\b|\(draft\)|\b316\/2014\b|\b93\/13\/EEC\b/i;
const EXCLUDED_TOPICS = new Set(['scope-note-b2c']);

export function usable(list: unknown): Citation[] {
  const arr = Array.isArray(list) ? list : list && typeof list === 'object' && Array.isArray((list as { citations?: unknown }).citations) ? (list as { citations: unknown[] }).citations : [];
  return arr.filter((c): c is Citation => {
    if (!c || typeof c !== 'object') return false;
    const x = c as Record<string, unknown>;
    return (
      typeof x.rule_or_topic === 'string' && typeof x.instrument === 'string' && typeof x.url === 'string' &&
      /^https:\/\//.test(x.url) && /^(high|medium)$/i.test(String(x.confidence ?? '')) &&
      !EXCLUDED_TOPICS.has(x.rule_or_topic) && !EXCLUDED.test(`${x.instrument} ${x.article ?? ''}`)
    );
  });
}

/**
 * Our rule ids -> the topic keys used in citations.json where the two differ. This only routes entries to findings;
 * it adds no legal content.
 */
const ALIAS: Record<string, string[]> = {
  'spot-anti-assignment': ['assignment-novation'],
  'spot-audit': ['audit-rights'],
  'tax-indirect': ['tax-vat'],
  'tax-price-basis': ['tax-vat'],
  'tax-price-basis-conflict': ['tax-vat'],
  'tax-withholding-grossup': ['tax-gross-up'],
  'liability-cap-low': ['liability-cap', 'liability-cap-carve-outs'],
  'liability-cap': ['liability-cap-carve-outs'],
  // 'liability-uncapped' is an indemnity / no-cap card: the cap-carve-out rules (BGB § 276(3) etc.) do not fit it (jury R5).
  // 'governing-law' no longer pulls in 'international-sale-of-goods': CISG Art. 1(1)/6 already sits on that card.
};

/** Governing law read from the contract, and which reference jurisdictions to show for it. */
export interface LawContext {
  /** e.g. "Germany"; null = not detected. */
  governing: string | null;
  /** Jurisdiction codes of citations.json entries to show. */
  show: string[];
  /** True when the contract excludes the CISG. */
  cisgExcluded: boolean;
  notes: string[];
  /** What the contract is about, read from its wording; decides which references can apply at all. */
  facts: ContractFacts;
}

export interface ContractFacts {
  /** A sale of goods (shipments, Incoterms, goods), not only services. */
  goods: boolean;
  /** Cross-border signals (Incoterms, currency conversion, "international"). */
  international: boolean;
  /** Agricultural or food products (UTP Directive 2019/633). */
  agrifood: boolean;
  /** Perishable agri-food products (UTP Art. 2(5): unfit for sale within 30 days). */
  perishable: boolean;
  /** Online intermediation / platform services (P2B Regulation, VBER Art. 5(1)(d)). */
  platform: boolean;
  /** Personal data is processed (GDPR). */
  personalData: boolean;
  /** A party is a commercial agent (Directive 86/653/EEC). */
  agent: boolean;
  /** A party is a distributor / reseller / dealer (buys for resale). */
  distributor: boolean;
  /** Delivered Duty Paid: the seller imports, so import VAT (not an export or intra-EU exemption) is the point. */
  ddp: boolean;
  /** The contract has money owed by one side to the other (fees, price, invoices). */
  payments: boolean;
}

export function contractFacts(text: string): ContractFacts {
  return {
    goods: /\b(?:goods|shipments?|shipped|Incoterms|DDP|DAP|FOB|CIF|CFR|EXW|FCA|CPT|merchandise)\b/i.test(text),
    international: /\bIncoterms\b|\bexchange rate|\bcurrency conversion|\bcross-border\b|\binternational (?:sales?|shipments?|transport|carriage)\b|\bcustoms\b|\bcountry of (?:origin|destination)\b/i.test(text),
    agrifood: /\b(?:olive|food(?:stuffs?)?|agricultur\w*|fruits?|vegetables?|meat|fish|dairy|milk|cheese|wine|coffee|cocoa|grain|flour|sugar|honey|eggs)\b/i.test(text),
    perishable: /\bperishable\b|\bfresh (?:produce|fruits?|vegetables?|meat|fish|milk|dairy|bread|flowers|herbs)\b|\bchilled\b|\bbaked goods\b/i.test(text),
    platform: /\bonline intermediation\b|\bonline (?:platform|marketplace)\b|\bmarketplace\b|\bapp store\b|\bonline search engine\b/i.test(text),
    personalData: /\bpersonal (?:data|information)\b|\bdata subjects?\b|\bGDPR\b|\bdata protection\b/i.test(text),
    agent: /\(\s*(?:the\s+)?["“]Agent["”]\s*\)|\bcommercial agent\b|\bsales agent\b|\bagency agreement\b/i.test(text),
    distributor: /\b(?:distributor|reseller|dealer)\b/i.test(text),
    ddp: /\bDDP\b|Delivered Duty Paid/i.test(text),
    payments: /\b(?:fees?|price|prices|invoices?|payments?|payable)\b/i.test(text),
  };
}

const EU = ['Austria', 'Belgium', 'Bulgaria', 'Croatia', 'Cyprus', 'Czech Republic', 'Czechia', 'Denmark', 'Estonia', 'Finland', 'France', 'Greece', 'Hungary', 'Ireland', 'Italy', 'Latvia', 'Lithuania', 'Luxembourg', 'Malta', 'the Netherlands', 'Netherlands', 'Poland', 'Portugal', 'Romania', 'Slovakia', 'Slovenia', 'Spain', 'Sweden'];
const US_STATES = /^(?:the )?(?:State of |Commonwealth of )?(Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming)\b/;
const DEFAULT_NOTE = 'No governing law detected: EU, US and international references shown. Which of them applies depends on the governing law.';

export function lawContext(clauses: Pick<Clause, 'text'>[]): LawContext {
  const text = clauses.map((c) => c.text).join('\n');
  const m = text.match(/[Gg]overned by,?\s+(?:and\s+)?(?:construed|interpreted)?(?:\s+in accordance with)?,?\s*(?:the\s+)?laws?\s+of\s+(?:the\s+)?((?:State|Commonwealth) of [A-Z][a-z]+(?: [A-Z][a-z]+)?|[A-Z][A-Za-z]+(?: [A-Z][a-z]+)?(?: and Wales)?)/);
  const cisgExcluded = /(?:Convention on Contracts for the International Sale of Goods|\bCISG\b)[^.]{0,160}\b(?:shall not apply|does not apply|is (?:hereby )?excluded|will not apply)|\b(?:exclud\w*|not apply)\b[^.]{0,80}(?:Convention on Contracts for the International Sale of Goods|\bCISG\b)/i.test(text);
  const facts = contractFacts(text);
  const notes: string[] = [];
  notes.push(cisgExcluded ? 'The contract excludes the CISG, so CISG references are not shown.' : 'The contract text does not exclude the CISG.');
  const g = m?.[1]?.trim() ?? null;
  if (!g || /Governing Law/.test(g)) return { governing: null, show: ['EU', 'US', 'INTL'], cisgExcluded, notes: [DEFAULT_NOTE, ...(cisgExcluded ? notes : [])], facts };
  const name = g.replace(/^(?:State|Commonwealth) of /, '');
  if (/^Germany$/.test(name)) return { governing: 'Germany', show: ['EU', 'DE', 'INTL'], cisgExcluded, notes: ['German law chosen: EU, German and international references shown.', ...notes], facts };
  if (/^(?:England(?: and Wales)?|Scotland|Northern Ireland|the United Kingdom|United Kingdom)$/.test(name))
    return { governing: name, show: ['UK', 'INTL'], cisgExcluded: true, notes: [`${name} law chosen: UK references shown. The UK is not a party to the CISG, and UCTA s. 26 excludes international supply contracts from its reasonableness controls.`], facts };
  if (US_STATES.test(g) || US_STATES.test(name)) {
    const show = ['US', 'INTL'];
    if (/^New York$/.test(name)) show.push('US-NY');
    if (/^California$/.test(name)) show.push('US-CA');
    return { governing: name, show, cisgExcluded, notes: [`${name} law chosen: US federal, uniform (UCC) and international references shown${show.length > 2 ? `, plus ${name}` : ''}.`, ...notes], facts };
  }
  if (EU.includes(name)) return { governing: name, show: ['EU', 'INTL'], cisgExcluded, notes: [`${name} law chosen: EU and international references shown; national law is not mapped.`, ...notes], facts };
  return { governing: name, show: [], cisgExcluded, notes: [`${name} law chosen: no references are mapped for it.`], facts };
}

const NO_FACTS: ContractFacts = { goods: false, international: false, agrifood: false, perishable: false, platform: false, personalData: false, agent: false, distributor: false, ddp: false, payments: false };
const NO_CONTEXT: LawContext = { governing: null, show: ['EU', 'US', 'INTL'], cisgExcluded: false, notes: [DEFAULT_NOTE], facts: NO_FACTS };
const isCisg = (c: Citation) => /\bCISG\b|International Sale of Goods/i.test(c.instrument);

const topic = (c: Citation, t: string) => c.rule_or_topic.split(/[,;|]/).some((x) => norm(x) === norm(t));
const BUYER_ACTS = /\b(?:Distributor|Reseller|Dealer|Buyer|Purchaser|Retailer|Franchisee)\s+(?:shall|will|agrees?|undertakes?|covenants?|must)\b/;
const PAYEE_BOUND = /\b(?:Supplier|Seller|Provider|Vendor|Contractor|Consultant|Licensor)\s+(?:shall|may|will) not\b/;
const MUTUAL_Q = /\b(?:either|neither|each)\s+party\b|\bboth parties\b|\bthe parties\b/i;

/**
 * Applicability conditions, one per reference (or family of references). An entry is shown on a card only if every
 * condition that matches it holds for this contract (`f`) and this card's quoted sentence (`q`). Written after the
 * R5 lawyer review: a correct article on the wrong card is still wrong. See docs/legal/precision-review-2026-12-06.md.
 */
export const GATES: { name: string; when: (c: Citation) => boolean; ok: (f: ContractFacts, q: string) => boolean }[] = [
  { name: 'CISG: international sale of goods only', when: isCisg, ok: (f) => f.goods && f.international },
  { name: 'CISG Art. 25/64(1) does not describe a buyer\'s contractual right to cancel', when: (c) => isCisg(c) && /Art\. 25\b/.test(c.article), ok: () => false },
  { name: 'UCC Article 2: sale of goods only', when: (c) => /\bUCC\b|Uniform Commercial Code/.test(c.instrument) && /§\s*2-/.test(c.article), ok: (f) => f.goods },
  { name: 'UCC § 2-309(3): termination other than on an agreed event (not for breach)', when: (c) => /2-309/.test(c.article), ok: (_f, q) => !/\bcure|\bcured\b|\bremed|\bbreach/i.test(q) },
  { name: 'UCC § 2-306(1): output / requirements quantities only', when: (c) => /2-306\(1\)/.test(c.article), ok: (_f, q) => /\brequirements\b|\boutput\b/i.test(q) },
  { name: 'UCC § 2-302 adds nothing specific to an indemnity / no-cap card', when: (c) => /2-302/.test(c.article), ok: () => false },
  { name: 'Clayton Act s. 3: condition that the buyer not deal in competitors\' goods', when: (c) => /Clayton/.test(c.instrument), ok: (f, q) => f.goods && /\b(?:not|never)\b[^.]{0,80}\b(?:use|deal in|sell|handle|carry|purchase|buy)\b[^.]{0,80}\b(?:compet\w*|other (?:suppliers?|manufacturers?)|similar)/i.test(q) },
  { name: 'UTP Directive: agricultural and food products only', when: (c) => /2019\/633/.test(c.instrument), ok: (f) => f.agrifood },
  { name: 'UTP Art. 3(1)(b): perishable products only (Art. 2(5))', when: (c) => /2019\/633/.test(c.instrument) && /3\(1\)\(b\)/.test(c.article), ok: (f) => f.perishable },
  { name: 'P2B Regulation: online intermediation services only', when: (c) => /2019\/1150/.test(c.instrument), ok: (f) => f.platform },
  { name: 'VBER Art. 5(1)(d): online intermediation parity only', when: (c) => /2022\/720/.test(c.instrument) && /5\(1\)\(d\)/.test(c.article), ok: (f) => f.platform },
  { name: 'VBER Art. 5 / 1(1)(f): non-compete obligations on the BUYER only', when: (c) => /2022\/720/.test(c.instrument) && /Art\. 5\(1\)\((?:a|b)\)/.test(c.article), ok: (_f, q) => BUYER_ACTS.test(q) },
  { name: 'VBER Art. 1(1)(f) on a purchase commitment: only above 80% of the buyer\'s purchases', when: (c) => /2022\/720/.test(c.instrument) && /^Art\. 1\(1\)\(f\)$/.test(c.article.trim()), ok: (_f, q) => BUYER_ACTS.test(q) && /\b(?:80|eighty)\s*(?:%|per ?cent)|\ball (?:of )?(?:its|their) requirements\b|\bexclusively from\b|\bonly from\b/i.test(q) },
  { name: 'VBER Art. 4(b)-(d): only where the buyer\'s resale territory or customers are restricted', when: (c) => /2022\/720/.test(c.instrument) && /Art\. 4\(b\)/.test(c.article), ok: (_f, q) => BUYER_ACTS.test(q) && /\b(?:not|only)\b[^.]{0,80}\b(?:sell|resell|market|solicit|promote|ship|supply)\b[^.]{0,80}\b(?:outside|beyond|other territor\w*|other countr\w*|reserved|allocated|customers?)\b/i.test(q) },
  { name: 'Commercial Agents Directive / Ingmar: commercial agents only', when: (c) => /86\/653|Ingmar/.test(c.instrument), ok: (f, q) => f.agent && !/\bAgent\s+may terminate/.test(q) },
  { name: 'Commercial Agents Directive Art. 20: restraint on the agent', when: (c) => /86\/653/.test(c.instrument) && /Art\. 20/.test(c.article), ok: (_f, q) => /\bAgent\s+(?:shall|will|agrees?|undertakes?)/.test(q) },
  { name: 'HGB § 89b by analogy: principal ends a distributor relationship without breach', when: (c) => /89b/.test(c.article), ok: (f, q) => f.distributor && !/\b(?:Distributor|Dealer|Reseller)\s+may terminate/.test(q) && !/\bcure|\bbreach/i.test(q) },
  { name: 'HGB § 377: commercial sale of goods', when: (c) => /HGB/.test(c.instrument) && /377/.test(c.article), ok: (f) => f.goods },
  { name: 'Data Act Chapter IV: terms on data access and use only', when: (c) => /2023\/2854/.test(c.instrument), ok: (_f, q) => /\bdata\b/i.test(q) },
  { name: 'Data Act Art. 25: switching between data processing (cloud) services', when: (c) => /2023\/2854/.test(c.instrument) && /Art\. 25/.test(c.article), ok: (_f, q) => /\bcloud\b|\bSaaS\b|software as a service|\bhosted\b|data processing service/i.test(q) },
  { name: 'Product Liability Directive: claims of injured persons, not caps between the parties', when: (c) => /2024\/2853/.test(c.instrument), ok: (f, q) => f.goods && /\bproduct liability\b|\bpersonal injury\b|\bbodily injury\b|\bdeath\b/i.test(q) },
  { name: 'GDPR: personal data only', when: (c) => /GDPR|2016\/679/.test(c.instrument), ok: (f) => f.personalData },
  { name: 'GDPR Art. 28(3)(h): processor audits, not audits of books', when: (c) => /GDPR|2016\/679/.test(c.instrument) && /28\(3\)\(h\)/.test(c.article), ok: (_f, q) => /\bdata\b|\bprocessing\b|\bpersonal\b/i.test(q) },
  { name: 'Rome I Art. 4 / Brussels I bis Art. 4, 7: default rules apply only without a choice', when: (c) => (/Rome I|593\/2008/.test(c.instrument) && /Art\. 4/.test(c.article)) || (/Brussels|1215\/2012/.test(c.instrument) && /Art\. 4\(1\)/.test(c.article)), ok: (_f, q) => !/\bgoverned by\b|\blaws? of\b|\bjurisdiction\b/i.test(q) },
  { name: 'Brussels I bis Art. 25: a choice of court', when: (c) => /Brussels|1215\/2012/.test(c.instrument) && /Art\. 25/.test(c.article), ok: (_f, q) => /\bcourts?\b|\bjurisdiction\b|\bforum\b|\bvenue\b/i.test(q) },
  { name: 'Hague 2005: exclusive choice-of-court agreements', when: (c) => /Hague Convention/.test(c.instrument), ok: (_f, q) => /\bexclusive\b/i.test(q) && /\bcourts?\b|\bjurisdiction\b/i.test(q) },
  { name: 'New York Convention: arbitration agreements', when: (c) => /Arbitral Awards|New York, 1958/.test(c.instrument), ok: (_f, q) => /\barbitrat/i.test(q) },
  { name: 'VAT Art. 44/196: B2B services', when: (c) => /VAT|2006\/112/.test(c.instrument) && /Art\. 44/.test(c.article), ok: (f) => !f.goods },
  { name: 'VAT Art. 138(1)/146(1)(a): goods leaving an EU seller (not DDP imports into the EU)', when: (c) => /VAT|2006\/112/.test(c.instrument) && /Art\. 1(?:38|46)/.test(c.article), ok: (f, q) => f.goods && !f.ddp && !/\bDDP\b/.test(q) },
  { name: 'Tulică: price silent on VAT', when: (c) => /Tulic/.test(c.instrument), ok: (_f, q) => !/\b(?:VAT|tax(?:es)?)\b[^.]*\b(?:responsible|borne|bear|pay|payable by)\b/i.test(q) && !/\b(?:responsible|borne|bear|pay)\b[^.]*\b(?:VAT|tax(?:es)?)\b/i.test(q) },
  { name: 'Wayfair: US sales / use tax', when: (c) => /Wayfair/.test(c.instrument), ok: (_f, q) => /\bsales\b[^.]{0,20}\b(?:tax|use)\b|\buse tax/i.test(q) },
  { name: 'Interest and Royalties Directive / OECD Art. 12: royalties or interest', when: (c) => /2003\/49|OECD/.test(c.instrument), ok: (_f, q) => /\broyalt|\binterest\b|\blicen[cs]e fee/i.test(q) },
  { name: 'Late Payment Directive Art. 6/7(3): recovery-cost compensation', when: (c) => /2011\/7/.test(c.instrument) && /Art\. 6\(1\)/.test(c.article), ok: (_f, q) => /\bcompensat|\brecovery cost|\bcollection cost/i.test(q) },
  { name: 'Late Payment Directive Art. 7(2): a term excluding interest', when: (c) => /2011\/7/.test(c.instrument) && /Art\. 7\(2\)/.test(c.article), ok: (_f, q) => /\bno interest\b|\bwithout interest\b|\binterest\b[^.]{0,40}\b(?:excluded|waived)\b|\bnot accrue\b/i.test(q) },
  { name: 'Payment-period rules: the sentence must set a payment period', when: (c) => topic(c, 'payment-term'), ok: (_f, q) => /\b(?:pay|pays|paid|payable|due)\b[^.]{0,80}\bwithin\b|\bnet\s*\d+|\bwithin\b[^.]{0,80}\b(?:pay|paid|payable)\b/i.test(q) },
  { name: 'UCC § 9-406(d): protects the party owed money', when: (c) => /9-406/.test(c.article), ok: (f, q) => f.payments && (MUTUAL_Q.test(q) || PAYEE_BOUND.test(q)) },
  { name: 'EU Trade Mark Regulation: trade marks only', when: (c) => /2017\/1001/.test(c.instrument), ok: (_f, q) => /\btrade ?marks?\b/i.test(q) },
  { name: 'TTBER: technology licences', when: (c) => /2026\/877|Technology Transfer/.test(c.instrument), ok: (_f, q) => /\bpatent|\bknow-how\b|\blicen[cs]|\btechnology\b|\bsoftware\b/i.test(q) },
  { name: 'NY GOL § 5-903: service, maintenance or repair contracts', when: (c) => /5-903/.test(c.article), ok: (_f, q) => /\bservice|\bmaintenance\b|\brepair\b/i.test(q) },
];

/** True when every applicability condition for `c` holds for this contract and card. */
export function applies(c: Citation, f: ContractFacts, quote: string): boolean {
  return GATES.every((g) => !g.when(c) || g.ok(f, quote));
}

/**
 * Entries whose rule_or_topic names one of `keys`, filtered to the contract's jurisdictions and to the applicability
 * conditions above (`quote` = the card's quoted sentence). High first.
 */
export function lawFor(keys: (string | undefined)[], list: Citation[] = LAW, ctx: LawContext = NO_CONTEXT, quote = ''): Citation[] {
  const all = keys.filter(Boolean).flatMap((k) => [k!, ...(ALIAS[k!] ?? [])]);
  const want = new Set(all.map(norm));
  const facts = ctx.facts ?? NO_FACTS;
  const out = list.filter(
    (c) =>
      c.rule_or_topic.split(/[,;|]/).some((t) => want.has(norm(t))) &&
      ctx.show.includes(c.jurisdiction ?? 'INTL') &&
      !(ctx.cisgExcluded && isCisg(c)) &&
      applies(c, facts, quote),
  );
  // High before medium; within that, the chosen national law (DE, UK, US-NY, US-CA) before EU / US / international.
  const national = (c: Citation) => Number(['DE', 'UK', 'US-NY', 'US-CA'].includes(c.jurisdiction ?? ''));
  return out
    .map((c, i) => ({ c, i }))
    .sort((a, b) => Number(/high/i.test(b.c.confidence)) - Number(/high/i.test(a.c.confidence)) || national(b.c) - national(a.c) || a.i - b.i)
    .map((x) => x.c);
}

/** True when the legal review found no general statute for this contract pattern (shown as "no statute mapped"). */
export function patternOnly(keys: (string | undefined)[]): boolean {
  const all = keys.filter(Boolean).flatMap((k) => [k!, ...(ALIAS[k!] ?? [])]);
  return all.some((k) => PATTERN_ONLY.has(k));
}

export const LAW: Citation[] = usable(raw);
const PATTERN_ONLY = new Set<string>((raw as { patternOnly?: string[] }).patternOnly ?? []);
export const LAW_DISCLAIMER = 'Not legal advice; references for discussion with a qualified lawyer.';
