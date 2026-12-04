/**
 * Privacy layer: strips direct identifiers BEFORE any text leaves the browser.
 * The mapping stays client-side so verified AI quotes can be restored afterwards.
 *
 * What is replaced: e-mail addresses, IBANs, phone numbers (international "+" format plus common Turkish and
 * US/Canada local formats), labelled tax IDs, and the party names defined in the preamble ("Acme Ltd. (the "Supplier")").
 * What is NOT replaced: other names (people, signatories, third parties), postal addresses, unlabelled numbers.
 */
export interface Redaction {
  text: string;
  map: Record<string, string>; // placeholder -> original
  count: number;
}

const PATTERNS: [string, RegExp][] = [
  ['EMAIL', /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g],
  ['IBAN', /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,3})?\b/g],
  // International format: +44 20 7946 0958
  ['PHONE', /\+\d[\d\s().-]{7,}\d/g],
  // Turkish local format: 0532 123 45 67, 0 (212) 555 12 34, 0212-555-1234
  ['PHONE', /(?<![\d+])0\s?\(?[2-5]\d{2}\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}(?!\d)/g],
  // US/Canada local format: (212) 555-0147, 212-555-0147, 212.555.0147
  ['PHONE', /(?<![\d+])(?:\(\d{3}\)\s?|\d{3}[-.])\d{3}[-.\s]\d{4}(?!\d)/g],
  ['TAXID', /\b(?:VAT|Tax ID|TIN|VKN|EIN)[:\s#]*[A-Z]{0,2}\d[\d-]{6,}\b/gi],
];

import { sideOf } from './segment';

export interface PartyName {
  /** Defined term, e.g. "Supplier". */
  role: string;
  /** Legal name as written in the contract, e.g. "Halcyon Olive Works Ltd." */
  name: string;
}

const NAME_WORD = "[A-Z][A-Za-z0-9&'.-]*";
const PARTY_DEF = new RegExp(`(${NAME_WORD}(?:\\s+(?:${NAME_WORD}|&|of|de|van|von|der))*)\\s*,?\\s*\\((?:the\\s+)?"([A-Z][A-Za-z ]{1,30})"\\)`, 'g');
const SUFFIX = /[\s,]+(?:Ltd\.?|Limited|LLC|L\.L\.C\.|Inc\.?|Incorporated|Corp\.?|Corporation|AG|GmbH|S\.?A\.?|S\.?A\.?S\.?|B\.?V\.?|N\.?V\.?|PLC|LLP|LP|Co\.?|A\.?Ş\.?|Pty|Oy|AB|SRL|S\.?r\.?l\.?)$/i;
const NOT_A_NAME = /^(?:This|The|An?|Each|Any|Such|Agreement|Contract|Party|Parties|Schedule|Section|Clause|Article)$/i;
const LETTERS = 'ABCDEFGH';
/** Defined terms that name a party. "European Union (the "Territory")" must not be treated as one. */
const GENERIC_ROLE = /^(?:Company|Party [A-Z]|Employer|Employee|Lessor|Lessee|Landlord|Tenant|Partner|Agent|Principal|Lender|Borrower|Franchisor|Franchisee)$/i;
const isPartyRole = (role: string) => sideOf(role) !== null || GENERIC_ROLE.test(role);

/**
 * Finds the legal names of the parties from definitions such as `Halcyon Olive Works Ltd. (the "Supplier")`.
 * Only a capitalised name directly in front of the defined term is taken; "the individual named below (the "Contractor")"
 * yields nothing, which is the safe direction (nothing is replaced that might not be a name).
 */
export function detectPartyNames(text: string): PartyName[] {
  const out: PartyName[] = [];
  let m: RegExpExecArray | null;
  PARTY_DEF.lastIndex = 0;
  while ((m = PARTY_DEF.exec(text)) && out.length < LETTERS.length) {
    if (!isPartyRole(m[2].trim())) continue;
    let name = m[1].trim();
    // Drop leading sentence words that are capitalised only because of their position ("This Agreement ...").
    const words = name.split(/\s+/);
    while (words.length && NOT_A_NAME.test(words[0])) words.shift();
    name = words.join(' ');
    if (name.length < 3 || NOT_A_NAME.test(name)) continue;
    if (name.toLowerCase() === m[2].trim().toLowerCase()) continue;
    if (!out.some((p) => p.name === name)) out.push({ role: m[2].trim(), name });
  }
  return out;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Replaces identifiers with stable placeholders. `parties` (from detectPartyNames on the whole document) adds
 * [PARTY_A], [PARTY_B]… for the full legal name and [PARTY_A_SHORT] for the name without its company suffix.
 */
export function redact(input: string, map: Record<string, string> = {}, parties: PartyName[] = []): Redaction {
  let text = input;
  let count = 0;
  const reverse = new Map(Object.entries(map).map(([k, v]) => [v, k]));
  const put = (key: string, hit: string) => {
    count++;
    const existing = reverse.get(hit);
    if (existing) return existing;
    map[key] = hit;
    reverse.set(hit, key);
    return key;
  };

  parties.forEach((p, i) => {
    const letter = LETTERS[i];
    text = text.replace(new RegExp(`(?<![A-Za-z0-9])${esc(p.name)}(?![A-Za-z0-9])`, 'g'), (hit) => put(`[PARTY_${letter}]`, hit));
    const short = p.name.replace(SUFFIX, '').trim();
    if (short !== p.name && (short.length >= 6 || /\s/.test(short))) {
      text = text.replace(new RegExp(`(?<![A-Za-z0-9])${esc(short)}(?![A-Za-z0-9])`, 'g'), (hit) => put(`[PARTY_${letter}_SHORT]`, hit));
    }
  });

  for (const [label, re] of PATTERNS) {
    text = text.replace(re, (hit) => {
      const existing = reverse.get(hit);
      if (existing) {
        count++;
        return existing;
      }
      const n = Object.keys(map).filter((k) => k.startsWith(`[${label}_`)).length + 1;
      return put(`[${label}_${n}]`, hit);
    });
  }
  return { text, map, count };
}

export function restore(text: string, map: Record<string, string>): string {
  return text.replace(/\[(?:(?:EMAIL|IBAN|PHONE|TAXID)_\d+|PARTY_[A-H](?:_SHORT)?)\]/g, (k) => map[k] ?? k);
}
