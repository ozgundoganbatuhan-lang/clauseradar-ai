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
  'liability-uncapped': ['liability-cap-carve-outs'],
  'governing-law': ['international-sale-of-goods'],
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
}

const EU = ['Austria', 'Belgium', 'Bulgaria', 'Croatia', 'Cyprus', 'Czech Republic', 'Czechia', 'Denmark', 'Estonia', 'Finland', 'France', 'Greece', 'Hungary', 'Ireland', 'Italy', 'Latvia', 'Lithuania', 'Luxembourg', 'Malta', 'the Netherlands', 'Netherlands', 'Poland', 'Portugal', 'Romania', 'Slovakia', 'Slovenia', 'Spain', 'Sweden'];
const US_STATES = /^(?:the )?(?:State of |Commonwealth of )?(Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming)\b/;
const DEFAULT_NOTE = 'No governing law detected: EU, US and international references shown. Which of them applies depends on the governing law.';

export function lawContext(clauses: Pick<Clause, 'text'>[]): LawContext {
  const text = clauses.map((c) => c.text).join('\n');
  const m = text.match(/[Gg]overned by,?\s+(?:and\s+)?(?:construed|interpreted)?(?:\s+in accordance with)?,?\s*(?:the\s+)?laws?\s+of\s+(?:the\s+)?((?:State|Commonwealth) of [A-Z][a-z]+(?: [A-Z][a-z]+)?|[A-Z][A-Za-z]+(?: [A-Z][a-z]+)?(?: and Wales)?)/);
  const cisgExcluded = /(?:Convention on Contracts for the International Sale of Goods|\bCISG\b)[^.]{0,160}\b(?:shall not apply|does not apply|is (?:hereby )?excluded|will not apply)|\b(?:exclud\w*|not apply)\b[^.]{0,80}(?:Convention on Contracts for the International Sale of Goods|\bCISG\b)/i.test(text);
  const notes: string[] = [];
  notes.push(cisgExcluded ? 'The contract excludes the CISG, so CISG references are not shown.' : 'The contract text does not exclude the CISG.');
  const g = m?.[1]?.trim() ?? null;
  if (!g || /Governing Law/.test(g)) return { governing: null, show: ['EU', 'US', 'INTL'], cisgExcluded, notes: [DEFAULT_NOTE, ...(cisgExcluded ? notes : [])] };
  const name = g.replace(/^(?:State|Commonwealth) of /, '');
  if (/^Germany$/.test(name)) return { governing: 'Germany', show: ['EU', 'DE', 'INTL'], cisgExcluded, notes: ['German law chosen: EU, German and international references shown.', ...notes] };
  if (/^(?:England(?: and Wales)?|Scotland|Northern Ireland|the United Kingdom|United Kingdom)$/.test(name))
    return { governing: name, show: ['UK', 'INTL'], cisgExcluded: true, notes: [`${name} law chosen: UK references shown. The UK is not a party to the CISG, and UCTA s. 26 excludes international supply contracts from its reasonableness controls.`] };
  if (US_STATES.test(g) || US_STATES.test(name)) {
    const show = ['US', 'INTL'];
    if (/^New York$/.test(name)) show.push('US-NY');
    if (/^California$/.test(name)) show.push('US-CA');
    return { governing: name, show, cisgExcluded, notes: [`${name} law chosen: US federal, uniform (UCC) and international references shown${show.length > 2 ? `, plus ${name}` : ''}.`, ...notes] };
  }
  if (EU.includes(name)) return { governing: name, show: ['EU', 'INTL'], cisgExcluded, notes: [`${name} law chosen: EU and international references shown; national law is not mapped.`, ...notes] };
  return { governing: name, show: [], cisgExcluded, notes: [`${name} law chosen: no references are mapped for it.`] };
}

const NO_CONTEXT: LawContext = { governing: null, show: ['EU', 'US', 'INTL'], cisgExcluded: false, notes: [DEFAULT_NOTE] };
const isCisg = (c: Citation) => /\bCISG\b|International Sale of Goods/i.test(c.instrument);

/** Entries whose rule_or_topic names one of `keys`, filtered to the contract's jurisdictions. High first. */
export function lawFor(keys: (string | undefined)[], list: Citation[] = LAW, ctx: LawContext = NO_CONTEXT): Citation[] {
  const all = keys.filter(Boolean).flatMap((k) => [k!, ...(ALIAS[k!] ?? [])]);
  const want = new Set(all.map(norm));
  const out = list.filter(
    (c) => c.rule_or_topic.split(/[,;|]/).some((t) => want.has(norm(t))) && ctx.show.includes(c.jurisdiction ?? 'INTL') && !(ctx.cisgExcluded && isCisg(c)),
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
