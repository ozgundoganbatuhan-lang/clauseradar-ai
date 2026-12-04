import type { Clause, Party, Side } from './types';

const NUMBERED = /^\s*(?:(?:section|clause|article)\s+)?(\d{1,2}(?:\.\d{1,2}){0,3})[.)]?\s+(.*)$/i;

/** Normalise whitespace produced by PDF/DOCX extraction while keeping line structure. */
export function normaliseText(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[   ]/g, ' ')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Split a contract into clauses. Numbered lines ("4.2 ...", "Section 4 ...") start a clause;
 * a short numbered line without a sub-number ("4. Delivery") is treated as a heading.
 * Falls back to paragraphs when the document has no numbering.
 */
export function segment(text: string): Clause[] {
  const lines = text.split('\n');
  const clauses: Clause[] = [];
  let heading = 'Preamble';
  let cur: Clause | null = null;
  let offset = 0;
  let preamble = '';
  let preambleStart = 0;
  let lastTop = 0;

  const push = () => {
    if (cur && cur.text.trim()) clauses.push({ ...cur, text: cur.text.trim() });
    cur = null;
  };

  for (const line of lines) {
    const m = line.match(NUMBERED);
    const lineStart = offset;
    offset += line.length + 1;
    // Guard against wrapped lines that merely start with a number ("30 days ..."):
    // numbering must stay monotonic (same section or the next one).
    const top = m ? parseInt(m[1], 10) : NaN;
    const plausible = m && (lastTop === 0 ? top <= 3 : top === lastTop || top === lastTop + 1);
    if (m && plausible) {
      lastTop = top;
      const num = m[1];
      const rest = m[2].trim();
      const isHeading = !num.includes('.') && rest.length < 60 && !/[.;:]$/.test(rest) && !/\b(shall|may|will|must)\b/i.test(rest);
      if (isHeading) {
        push();
        heading = rest;
        continue;
      }
      push();
      cur = { id: num, heading, text: rest, start: lineStart + line.indexOf(rest) };
    } else if (cur) {
      if (line.trim()) cur.text += ' ' + line.trim();
    } else if (line.trim()) {
      if (!preamble) preambleStart = lineStart;
      preamble += (preamble ? ' ' : '') + line.trim();
    }
  }
  push();

  if (clauses.length < 2) {
    // Unnumbered document: paragraphs become clauses.
    const paras = text.split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, ' ').trim()).filter((p) => p.length > 20);
    let pos = 0;
    return paras.map((p, i) => {
      const start = text.indexOf(p.slice(0, 20), pos);
      pos = Math.max(pos, start);
      return { id: `P${i + 1}`, heading: 'Paragraph', text: p, start: Math.max(0, start) };
    });
  }
  if (preamble) clauses.unshift({ id: '0', heading: 'Preamble', text: preamble, start: preambleStart });
  return clauses;
}

const PROVIDER_WORDS = ['supplier', 'seller', 'vendor', 'provider', 'licensor', 'contractor', 'consultant', 'freelancer', 'manufacturer', 'exporter', 'service provider', 'agency', 'developer'];
const CUSTOMER_WORDS = ['customer', 'buyer', 'purchaser', 'distributor', 'client', 'licensee', 'importer', 'subscriber', 'reseller'];

export function sideOf(name: string): Side | null {
  const n = name.toLowerCase();
  if (PROVIDER_WORDS.includes(n)) return 'provider';
  if (CUSTOMER_WORDS.includes(n)) return 'customer';
  return null;
}

/** Detect the parties from defined terms such as (the "Supplier"). */
export function detectParties(text: string): Party[] {
  const found = new Map<string, Party>();
  const re = /\((?:the\s+)?"([A-Z][A-Za-z ]{1,30})"\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const name = m[1].trim();
    const side = sideOf(name);
    if (side && !found.has(name)) found.set(name, { name, side });
  }
  if (found.size === 0) {
    for (const w of [...PROVIDER_WORDS, ...CUSTOMER_WORDS]) {
      const r = new RegExp(`\\bthe ${w}\\b`, 'i');
      const hit = text.match(r);
      if (hit) {
        const name = w.replace(/\b\w/g, (c) => c.toUpperCase());
        found.set(name, { name, side: sideOf(w) });
      }
      if (found.size >= 2) break;
    }
  }
  return [...found.values()].slice(0, 4);
}

export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.;])\s+(?=[A-Z(])/)
    .map((s) => s.trim())
    .filter(Boolean);
}
