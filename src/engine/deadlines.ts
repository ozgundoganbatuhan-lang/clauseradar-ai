import { splitSentences } from './segment';
import type { Clause } from './types';

/**
 * Deadline & obligation calendar. Reads the periods that matter (initial term, renewal opt-out notice,
 * payment terms, cure periods, notice periods, obligations that survive the end) from the contract text,
 * sentence by sentence, and turns the ones that can be pinned to a date into calendar reminders.
 * Pure and deterministic: runs in the browser, nothing is sent anywhere.
 */

export type Unit = 'day' | 'month' | 'year';
export type DeadlineKind = 'term-end' | 'renewal-optout' | 'after-end' | 'payment' | 'cure' | 'notice';
export interface Period {
  n: number;
  unit: Unit;
}
export interface Deadline {
  id: string;
  kind: DeadlineKind;
  clauseId: string;
  heading: string;
  title: string;
  /** The sentence it was read from, verbatim. */
  quote: string;
  period: Period;
  /** YYYY-MM-DD when it can be pinned to a date (given the start date); undefined for "per invoice" style periods. */
  date?: string;
  /** How the date was worked out, or when the period starts running. */
  note: string;
}

const WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  fourteen: 14, fifteen: 15, twenty: 20, thirty: 30, sixty: 60, ninety: 90,
};
const DUR = new RegExp(String.raw`(?:\((\d{1,3})\)|\b(\d{1,3})\b|\b(${Object.keys(WORDS).join('|')})\b)[\s-]*(?:calendar\s+|business\s+|working\s+)?(day|month|year)s?\b`, 'gi');

/** Every duration in a sentence with its position: "one hundred eighty (180) days" → 180 day. */
export function durations(s: string): (Period & { at: number })[] {
  const out: (Period & { at: number })[] = [];
  DUR.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = DUR.exec(s))) {
    const n = m[1] ? Number(m[1]) : m[2] ? Number(m[2]) : WORDS[m[3].toLowerCase()];
    if (!n) continue;
    out.push({ n, unit: m[4].toLowerCase() as Unit, at: m.index });
  }
  return out;
}

export const fmtPeriod = (p: Period) => `${p.n} ${p.unit}${p.n === 1 ? '' : 's'}`;

/** Calendar maths on YYYY-MM-DD strings, in UTC, clamping to month end (31 Jan + 1 month = 28/29 Feb). */
export function addPeriod(iso: string, p: Period, sign: 1 | -1 = 1): string {
  const [y, mo, d] = iso.split('-').map(Number);
  if (p.unit === 'day') return new Date(Date.UTC(y, mo - 1, d + sign * p.n)).toISOString().slice(0, 10);
  const months = (p.unit === 'year' ? 12 : 1) * p.n * sign;
  const target = new Date(Date.UTC(y, mo - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return target.toISOString().slice(0, 10);
}

const isIso = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'));

const TERM = /\b(?:initial\s+|subscription\s+|contract\s+)?term\b[^.;]{0,40}?\b(?:of|is|shall be|will be)\b/i;
const RENEW = /\brenew/i;
const BEFORE = /\b(?:before|prior to|preceding)\b/i;
const CURE = /\b(?:cure|cured|uncured|remed(?:y|ied))\b/i;
const PAY = /\b(?:pay|paid|payment|invoice)/i;
const AFTER_END = /\b(?:during the term\b[^.;]{0,60}\band for\b|after (?:this agreement (?:ends|expires|terminates)|(?:the )?(?:termination|expiry|expiration|end))|following (?:termination|expiry)|thereafter|upon (?:termination|expiry)|on termination)\b/i;
const NOTICE = /\bnotice\b/i;

/**
 * @param clauses segmented contract
 * @param start   start date the user sets (YYYY-MM-DD). Dates are only as good as this assumption.
 */
export function extractDeadlines(clauses: Clause[], start: string): Deadline[] {
  const begin = isIso(start) ? start : new Date().toISOString().slice(0, 10);
  const raw: Omit<Deadline, 'id' | 'date' | 'note'>[] = [];
  let term: { p: Period; clauseId: string } | null = null;
  const add = (c: Clause, kind: DeadlineKind, quote: string, period: Period, title: string) => {
    if (!raw.some((r) => r.clauseId === c.id && r.kind === kind)) raw.push({ kind, clauseId: c.id, heading: c.heading, title, quote, period });
  };
  for (const c of clauses) {
    if (c.id === '0') continue;
    for (const s of splitSentences(c.text)) {
      const ds = durations(s);
      if (!ds.length) continue;
      const tm0 = s.match(TERM);
      // "During the term of the Agreement and for six months after" describes a survival, not the term length.
      const tm = tm0 && !/\bduring\s+(?:the\s+)?$/i.test(s.slice(0, tm0.index)) ? tm0 : null;
      const termDur = tm ? ds.find((d) => d.at >= (tm.index ?? 0) + tm[0].length - 1 && d.at - ((tm.index ?? 0) + tm[0].length) < 30 && d.unit !== 'day') : undefined;
      if (termDur) {
        if (!term) term = { p: termDur, clauseId: c.id };
        add(c, 'term-end', s, termDur, `Initial term ends (${fmtPeriod(termDur)})`);
      }
      if (RENEW.test(s) && NOTICE.test(s) && BEFORE.test(s)) {
        const b = s.search(BEFORE);
        const optOut = ds.filter((d) => d.at < b && d !== termDur).pop();
        if (optOut) {
          add(c, 'renewal-optout', s, optOut, `Last day to stop the automatic renewal (${fmtPeriod(optOut)} notice)`);
          continue;
        }
      }
      if (termDur) continue;
      const first = ds[0];
      if (CURE.test(s)) add(c, 'cure', s, first, `Cure period: ${fmtPeriod(first)} to fix a breach after notice`);
      else if (PAY.test(s) && /\bwithin\b|\bafter\b|\bof receipt\b|\bnet\b/i.test(s) && first.unit === 'day') add(c, 'payment', s, first, `Payment term: ${fmtPeriod(first)}`);
      else if (AFTER_END.test(s)) {
        const d = ds.find((x) => x.at > s.search(/\bduring the term\b/i)) ?? first;
        add(c, 'after-end', s, d, `Runs ${fmtPeriod(d)} after the contract ends`);
      } else if (NOTICE.test(s)) add(c, 'notice', s, first, `Notice period: ${fmtPeriod(first)}`);
    }
  }
  const termEnd = term ? addPeriod(begin, term.p) : undefined;
  return raw.map((r, i) => {
    let date: string | undefined;
    let note: string;
    if (r.kind === 'term-end') {
      date = addPeriod(begin, r.period);
      note = `Start date + ${fmtPeriod(r.period)}.`;
    } else if (r.kind === 'renewal-optout') {
      if (termEnd) {
        date = addPeriod(termEnd, r.period, -1);
        note = `Initial term end (${termEnd}) − ${fmtPeriod(r.period)}. Miss it and the contract renews.`;
      } else note = `${fmtPeriod(r.period)} before the end of each term; no term length was found to date it.`;
    } else if (r.kind === 'after-end') {
      if (termEnd) {
        date = addPeriod(termEnd, r.period);
        note = `Assumes the contract ends at the end of the initial term (${termEnd}) + ${fmtPeriod(r.period)}.`;
      } else note = `Runs for ${fmtPeriod(r.period)} from whenever the contract ends.`;
    } else if (r.kind === 'payment') note = 'Runs from the trigger in the clause (invoice, delivery, approval) every time: not a single calendar date.';
    else if (r.kind === 'cure') note = 'Starts when a breach notice is received.';
    else note = 'Starts when the notice is given.';
    return { ...r, id: `d${i + 1}`, date, note };
  }).sort((a, b) => (a.date && b.date ? a.date.localeCompare(b.date) : a.date ? -1 : b.date ? 1 : 0));
}

/* ---------- .ics (RFC 5545) ---------- */

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
/** Fold content lines at 75 octets (UTF-8 aware). */
function fold(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = '';
  for (const ch of line) {
    if (enc.encode(cur + ch).length > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = ch;
    } else cur += ch;
  }
  out.push(cur);
  return out.join('\r\n ');
}
const ymd = (iso: string) => iso.replace(/-/g, '');
function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

/** Calendar file with one all-day event per dated deadline, each citing its clause verbatim, with a reminder before it. */
export function toIcs(docName: string, items: Deadline[], disclaimer: string, now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ClauseRadar AI//Deadline calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${esc(`ClauseRadar: ${docName}`)}`];
  for (const d of items.filter((x) => x.date)) {
    const next = addPeriod(d.date!, { n: 1, unit: 'day' });
    const lead = d.kind === 'renewal-optout' ? 30 : 14;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${hash(docName + d.clauseId + d.kind + d.date)}-${d.id}@clauseradar-ai`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd(d.date!)}`,
      `DTEND;VALUE=DATE:${ymd(next)}`,
      `SUMMARY:${esc(`§${d.clauseId} ${d.title}`)}`,
      `DESCRIPTION:${esc(`${docName}, clause ${d.clauseId} (${d.heading}):\n"${d.quote}"\n\n${d.note}\n\n${disclaimer}`)}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${esc(`In ${lead} days: §${d.clauseId} ${d.title}`)}`,
      `TRIGGER:-P${lead}D`,
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
