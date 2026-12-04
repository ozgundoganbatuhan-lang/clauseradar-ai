import type { Clause } from './types';

/** Canonical form used to compare quotes: case, quotes, dashes and whitespace are ignored. */
export function canon(s: string): string {
  return s
    .toLowerCase()
    .replace(/[‘’“”"'`]/g, '')
    .replace(/[–—-]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/[\s.;,:]+$/, '')
    .trim();
}

export interface Located {
  clauseId: string;
  /** The exact original substring from the clause text. */
  exact: string;
}

/**
 * Hallucination firewall: an AI finding is only kept if its quote exists in the contract.
 * Looks in the claimed clause first, then anywhere (and re-anchors the clause id).
 * Returns the verbatim original slice so the UI never shows model-paraphrased text as a quote.
 */
export const MIN_QUOTE_CHARS = 25;
export const MIN_QUOTE_WORDS = 4;

/** A quote must be long enough to be specific: at least 25 characters AND at least 4 words (canonical form). */
export function quoteLongEnough(quote: string): boolean {
  const q = canon(quote);
  return q.length >= MIN_QUOTE_CHARS && q.split(' ').filter(Boolean).length >= MIN_QUOTE_WORDS;
}

export function locateQuote(quote: string, clauses: Clause[], claimedId?: string): Located | null {
  const q = canon(quote);
  if (!quoteLongEnough(quote)) return null;
  const order = [...clauses].sort((a, b) => (a.id === claimedId ? -1 : b.id === claimedId ? 1 : 0));
  for (const c of order) {
    const exact = findExact(c.text, q);
    if (exact) return { clauseId: c.id, exact };
  }
  return null;
}

function findExact(text: string, q: string): string | null {
  // Map canonical-string positions back to the original text.
  let canonStr = '';
  const back: number[] = [];
  let prevSpace = false;
  for (let i = 0; i < text.length; i++) {
    let ch = text[i].toLowerCase();
    if (/[‘’“”"'`]/.test(ch)) continue;
    if (/[–—]/.test(ch)) ch = '-';
    if (/\s/.test(ch)) {
      if (prevSpace || canonStr.length === 0) continue;
      ch = ' ';
      prevSpace = true;
    } else prevSpace = false;
    canonStr += ch;
    back.push(i);
  }
  const at = canonStr.indexOf(q);
  if (at < 0) return null;
  const start = back[at];
  const end = back[at + q.length - 1] + 1;
  return text.slice(start, end);
}

/** Numbers in a piece of text, normalised ("480,000" -> 480000, "2%" -> 2). Clause references ("clause 4.2", "§7.2") are skipped. */
export function numbersIn(text: string): number[] {
  const out: number[] = [];
  const re = /(?:(clause|clauses|section|sections|article|§)\s*)?(\d[\d.,]*\d|\d)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m[1]) continue;
    const n = Number(m[2].replace(/,(?=\d{3}\b)/g, '').replace(/,/g, '.').replace(/\.$/, ''));
    if (Number.isFinite(n)) out.push(n);
  }
  return out;
}

/**
 * Explanation check for AI rewrites of RULE findings (which carry no quote of their own): every number the AI
 * explanation mentions must already be in the contract text or in the rule's own, deterministically computed
 * explanation. Returns the numbers that are in neither; an empty list means the explanation may replace the rule text.
 * This catches invented figures. It does not check the reasoning around them.
 */
export function unsupportedNumbers(aiExplanation: string, contractText: string, ruleExplanation: string, clauseId = ''): number[] {
  const allowed = new Set([...numbersIn(contractText), ...numbersIn(ruleExplanation)]);
  for (const part of clauseId.split('.')) if (part && Number.isFinite(Number(part))) allowed.add(Number(part));
  if (Number.isFinite(Number(clauseId))) allowed.add(Number(clauseId));
  return [...new Set(numbersIn(aiExplanation).filter((n) => !allowed.has(n)))];
}
