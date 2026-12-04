import type { CompareAiRequest, CompareAiResponse } from './ai-contract';
import { prepare } from './analyze';
import { findAmounts, fmt } from './fx';
import { detectPartyNames, redact, restore } from './redact';
import { cleanup, diffWords, type Op, type RedlinedClause } from './redline';
import { daysIn, makeContext, monthsIn, runRules, yearsIn } from './rules';
import { score } from './score';
import type { Clause, Finding, Party, Severity } from './types';
import { locateQuote, quoteLongEnough, unsupportedNumbers } from './verify';

/**
 * "Compare versions — what changed and who it favours."
 * Two versions of the same contract are segmented, aligned clause by clause, diffed word by word, and the
 * deterministic rules are run on both, so every change gets a risk delta and a verdict from the chosen party's seat.
 * Everything in this file except explainChanges() is pure and offline.
 */

// ---------- alignment ----------

export interface AlignedPair {
  before: Clause | null;
  after: Clause | null;
  /** How the two clauses were paired: same number, or wording similarity (renumbered / moved clause). */
  match: 'number' | 'fuzzy' | null;
  similarity: number;
}

const words = (s: string) => s.toLowerCase().match(/[a-z0-9%$€£]+/g) ?? [];

/** Word-overlap similarity (Dice coefficient on word multisets), 0..1. Order-insensitive and cheap. */
export function similarity(a: string, b: string): number {
  const x = words(a);
  const y = words(b);
  if (!x.length && !y.length) return 1;
  const count = new Map<string, number>();
  for (const w of x) count.set(w, (count.get(w) ?? 0) + 1);
  let shared = 0;
  for (const w of y) {
    const c = count.get(w) ?? 0;
    if (c > 0) {
      shared++;
      count.set(w, c - 1);
    }
  }
  return (2 * shared) / (x.length + y.length);
}

const sameHeading = (a: Clause, b: Clause) => a.heading.trim().toLowerCase() === b.heading.trim().toLowerCase();

export const SAME_NUMBER_MIN = 0.5;
export const FUZZY_MIN = 0.6;
export const REWRITE_MIN = 0.25;

/**
 * Align the clauses of two versions.
 *  1. Same clause number and clearly the same clause (similar wording; a changed heading needs a closer match;
 *     skipped when another clause of the revision is clearly closer).
 *  2. Fuzzy fallback for what is left: best wording similarity first, so inserted or deleted clauses that shift
 *     the numbering ("4.2" becomes "4.3") are still paired with their real counterpart.
 *  3. Same number and heading but heavily rewritten: paired as a rewrite in place.
 * Whatever remains is an added or a removed clause. Output follows the order of the revised version.
 */
export function alignClauses(a: Clause[], b: Clause[]): AlignedPair[] {
  const pairOfA = new Map<number, { j: number; match: 'number' | 'fuzzy'; similarity: number }>();
  const usedB = new Set<number>();
  const take = (i: number, j: number, match: 'number' | 'fuzzy', sim: number) => {
    pairOfA.set(i, { j, match, similarity: sim });
    usedB.add(j);
  };
  const indexB = new Map<string, number>();
  b.forEach((c, j) => {
    if (!indexB.has(c.id)) indexB.set(c.id, j);
  });

  // 1. number (+ heading)
  a.forEach((ca, i) => {
    const j = indexB.get(ca.id);
    if (j === undefined || usedB.has(j)) return;
    const sim = ca.text === b[j].text ? 1 : similarity(ca.text, b[j].text);
    if (sim < (sameHeading(ca, b[j]) ? SAME_NUMBER_MIN : 0.7)) return;
    // A new clause can take over a number and still share boilerplate with the old one. If another clause of the
    // revision is clearly closer, leave this one to the fuzzy pass.
    if (sim < 1 && b.some((cb, k) => k !== j && similarity(ca.text, cb.text) > Math.max(FUZZY_MIN, sim + 0.15))) return;
    take(i, j, 'number', sim);
  });

  // 2. fuzzy fallback
  const candidates: { i: number; j: number; sim: number; rank: number }[] = [];
  a.forEach((ca, i) => {
    if (pairOfA.has(i)) return;
    b.forEach((cb, j) => {
      if (usedB.has(j)) return;
      const sim = similarity(ca.text, cb.text);
      if (sim >= FUZZY_MIN) candidates.push({ i, j, sim, rank: sim + (sameHeading(ca, cb) ? 0.05 : 0) - Math.abs(i - j) * 1e-4 });
    });
  });
  candidates.sort((p, q) => q.rank - p.rank);
  for (const c of candidates) if (!pairOfA.has(c.i) && !usedB.has(c.j)) take(c.i, c.j, b[c.j].id === a[c.i].id ? 'number' : 'fuzzy', c.sim);

  // 3. rewritten in place
  a.forEach((ca, i) => {
    if (pairOfA.has(i)) return;
    const j = indexB.get(ca.id);
    if (j === undefined || usedB.has(j) || !sameHeading(ca, b[j])) return;
    const sim = similarity(ca.text, b[j].text);
    if (sim >= REWRITE_MIN) take(i, j, 'number', sim);
  });

  // Output in revised order; a removed clause sits right after the clause that preceded it in the original.
  const aOfB = new Map<number, number>();
  for (const [i, p] of pairOfA) aOfB.set(p.j, i);
  const out: AlignedPair[] = [];
  const emitted = new Set<number>();
  const emitRemovedUpTo = (limit: number) => {
    for (let i = 0; i < limit; i++) {
      if (pairOfA.has(i) || emitted.has(i)) continue;
      emitted.add(i);
      out.push({ before: a[i], after: null, match: null, similarity: 0 });
    }
  };
  b.forEach((cb, j) => {
    const i = aOfB.get(j);
    if (i === undefined) {
      out.push({ before: null, after: cb, match: null, similarity: 0 });
      return;
    }
    emitRemovedUpTo(i);
    const p = pairOfA.get(i)!;
    out.push({ before: a[i], after: cb, match: p.match, similarity: p.similarity });
  });
  emitRemovedUpTo(a.length);
  return out;
}

// ---------- word-level, side-by-side diff ----------

const MAX_DIFF_CELLS = 6_000_000;
/** Like the redline tokenizer, but a figure such as "50,000" or "1.5" is one token, so "1,000 → 50,000" reads as one edit. */
const tokens = (s: string) => s.match(/\s+|\d+(?:[.,]\d+)+|[A-Za-z0-9%$€£']+|[^\sA-Za-z0-9]/g) ?? [];

/** Word-level diff of two clause texts. Very long clauses fall back to a whole-clause replace to bound memory. */
export function diffClause(before: string, after: string): Op[] {
  if (before === after) return before ? [{ kind: 'eq', text: before }] : [];
  if (!before) return [{ kind: 'ins', text: after }];
  if (!after) return [{ kind: 'del', text: before }];
  if (before.length * after.length > MAX_DIFF_CELLS * 4) return [{ kind: 'del', text: before }, { kind: 'ins', text: after }];
  return cleanup(diffWords(before, after, tokens));
}

/** The two columns of the side-by-side view: the original shows deletions, the revision shows insertions. */
export function sideBySide(ops: Op[]): { left: Op[]; right: Op[] } {
  return { left: ops.filter((o) => o.kind !== 'ins'), right: ops.filter((o) => o.kind !== 'del') };
}

// ---------- risk deltas ----------

export type Verdict = 'worse' | 'better' | 'neutral';

export interface RiskDelta {
  kind: 'introduced' | 'removed' | 'escalated' | 'reduced' | 'changed' | 'reworded';
  /** Effect from the selected party's seat (with no party selected: worse = riskier, better = safer). */
  effect: Verdict;
  /** Signed size of the effect: positive = worse. */
  weight: number;
  text: string;
  ruleId?: string;
  category: Finding['category'];
  /** The finding the delta is about (revised version when it exists there). */
  finding: Finding;
}

interface Reading {
  value: number;
  unit: string;
  text: string;
}
interface Metric {
  label: (quote: string) => string;
  read: (quote: string) => Reading | null;
  /** True when a larger value is worse for the side the clause burdens. */
  higherHurts: boolean;
  /** Verb for a lower / a higher value. */
  verbs: [string, string];
}

const days = (pick: (d: number[]) => number, min = 0) => (q: string): Reading | null => {
  const d = daysIn(q).filter((n) => n >= min);
  if (!d.length) return null;
  const v = pick(d);
  return { value: v, unit: 'days', text: `${v} days` };
};
const max = (d: number[]) => Math.max(...d);
const min = (d: number[]) => Math.min(...d);
const CAP_RE = /(?:The\s+)?([A-Z][a-z]+)'s (?:total |aggregate |total aggregate )?liability[^.]*?shall not exceed ([^.;]+)/;

/** The number each rule's severity hangs on, so two versions of the same flag can be compared. */
export const METRICS: Record<string, Metric> = {
  'payment-term': { label: () => 'Payment term', read: days(max, 7), higherHurts: true, verbs: ['shortened', 'extended'] },
  'ld-uncapped': {
    label: () => 'Delay penalty',
    read: (q) => {
      const m = q.match(/(\d+(?:\.\d+)?)\s*%[^.;]*?\bper\s+(day|week)/i);
      if (!m) return null;
      const unit = m[2].toLowerCase();
      return { value: Number(m[1]) * (unit === 'week' ? 1 / 7 : 1), unit: 'pct/day', text: `${m[1]}% per ${unit}` };
    },
    higherHurts: true,
    verbs: ['lowered', 'raised'],
  },
  'late-interest': {
    label: () => 'Late-payment interest',
    read: (q) => {
      const m = q.match(/(\d+(?:\.\d+)?)\s*%\s*(?:per|a|each)\s*month/i);
      return m ? { value: Number(m[1]), unit: 'pct/month', text: `${m[1]}% per month` } : null;
    },
    higherHurts: true,
    verbs: ['lowered', 'raised'],
  },
  'liability-cap-low': {
    label: (q) => `${q.match(CAP_RE)?.[1] ?? 'Liability'}${q.match(CAP_RE) ? "'s liability" : ''} cap`,
    read: (q) => {
      const amount = q.match(CAP_RE)?.[2];
      if (!amount) return null;
      const months = monthsIn(amount);
      if (months.length) return { value: months[0], unit: 'months', text: `${months[0]} months of fees` };
      const money = findAmounts(amount)[0];
      return money ? { value: money.amount, unit: money.currency, text: fmt(money) } : null;
    },
    // A lower cap on one side's liability hurts the other side, which is the side the rule marks as burdened.
    higherHurts: false,
    verbs: ['lowered', 'raised'],
  },
  'auto-renew': { label: () => 'Opt-out notice window', read: days(max), higherHurts: true, verbs: ['shortened', 'extended'] },
  'termination-convenience': { label: () => 'Termination notice', read: days(min), higherHurts: false, verbs: ['shortened', 'extended'] },
  'breach-only-exit': { label: () => 'Cure period', read: days(max), higherHurts: true, verbs: ['shortened', 'extended'] },
  'non-compete': {
    label: () => 'Non-compete period',
    read: (q) => {
      const y = yearsIn(q);
      return y.length ? { value: y[0], unit: 'years', text: `${y[0]} year${y[0] === 1 ? '' : 's'}` } : null;
    },
    higherHurts: true,
    verbs: ['shortened', 'extended'],
  },
  'data-deletion': { label: () => 'Data deletion window', read: days(max), higherHurts: false, verbs: ['shortened', 'extended'] },
};

const SEV_WORD: Record<Severity, string> = { red: 'high risk', amber: 'negotiate', green: 'OK' };
const rating = (f: Finding) => (f.favours === 'you' ? 'in your favour' : SEV_WORD[f.severity]);
const bare = (title: string) => {
  const t = title.replace(/^In your favour: /, '');
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** How much a finding weighs on the selected party: a clause in their favour counts as a small benefit. */
function burden(f: Finding): number {
  if (f.favours === 'you') return -1;
  return f.severity === 'red' ? 3 : f.severity === 'amber' ? 2 : 0;
}

/** Translate "worse/better for the burdened side" into "worse/better for you". */
function forYou(dirForBurdened: number, f: Finding, you: Party | null): number {
  if (!you?.side) return dirForBurdened;
  if (f.hurts === 'provider' || f.hurts === 'customer') return f.hurts === you.side ? dirForBurdened : -dirForBurdened;
  return dirForBurdened;
}

const uncapped = (q: string) => /without (any )?(cap|limit)/i.test(q) || !/\b(cap|capped|maximum|not exceed)/i.test(q);
const effectOf = (w: number): Verdict => (w > 0 ? 'worse' : w < 0 ? 'better' : 'neutral');

/**
 * Compare the rule findings of one clause before and after the revision. Findings are matched by rule, so
 * "the same flag with a different number" (cap, days, percentage) is reported as a change of that number.
 */
export function riskDeltas(before: Finding[], after: Finding[], you: Party | null): RiskDelta[] {
  const out: RiskDelta[] = [];
  const key = (f: Finding) => f.ruleId ?? `${f.category}:${f.title}`;
  const prev = new Map(before.map((f) => [key(f), f]));
  const seen = new Set<string>();

  for (const a of after) {
    const k = key(a);
    seen.add(k);
    const b = prev.get(k);
    if (!b) {
      const w = burden(a);
      const text =
        a.favours === 'you'
          ? `New term in your favour: ${bare(a.title)}.`
          : a.severity === 'green'
            ? `New OK-rated term: ${a.title}.`
            : `New ${a.severity} flag introduced: ${a.title}.`;
      out.push({ kind: 'introduced', effect: effectOf(w), weight: w, text, ruleId: a.ruleId, category: a.category, finding: a });
      continue;
    }
    const parts: string[] = [];
    let metricDir = 0;
    const metric = a.ruleId ? METRICS[a.ruleId] : undefined;
    if (metric) {
      const rb = metric.read(b.quote);
      const ra = metric.read(a.quote);
      if (rb && ra && rb.unit === ra.unit && rb.value !== ra.value) {
        const up = ra.value > rb.value;
        parts.push(`${metric.label(a.quote)} ${metric.verbs[up ? 1 : 0]} from ${rb.text} to ${ra.text}`);
        metricDir += up === metric.higherHurts ? 1 : -1;
      } else if (rb && ra && rb.unit !== ra.unit) {
        parts.push(`${metric.label(a.quote)} changed from ${rb.text} to ${ra.text}`);
      }
    }
    if (a.ruleId === 'ld-uncapped' && uncapped(b.quote) !== uncapped(a.quote)) {
      const now = uncapped(a.quote);
      parts.push(now ? 'the cap on the penalty was removed' : 'the penalty is now capped');
      metricDir += now ? 1 : -1;
    }
    const db = burden(a) - burden(b);
    const ratingMoved = rating(a) !== rating(b);
    if (!parts.length && !ratingMoved) {
      if (a.quote !== b.quote) out.push({ kind: 'reworded', effect: 'neutral', weight: 0, text: `Wording changed inside a flagged sentence, still rated ${rating(a)}: ${bare(a.title)}.`, ruleId: a.ruleId, category: a.category, finding: a });
      continue;
    }
    const w = db !== 0 ? db : forYou(Math.sign(metricDir), a, you);
    const head = parts.length ? parts.join('; ') : bare(a.title);
    const tail = ratingMoved ? `rating moved from ${rating(b)} to ${rating(a)}` : `still rated ${rating(a)}`;
    const text = `${head.charAt(0).toUpperCase()}${head.slice(1)}${parts.length ? ' — ' : ': '}${tail}.`;
    out.push({ kind: db > 0 ? 'escalated' : db < 0 ? 'reduced' : 'changed', effect: effectOf(w), weight: w, text, ruleId: a.ruleId, category: a.category, finding: a });
  }

  for (const b of before) {
    if (seen.has(key(b))) continue;
    const w = -burden(b);
    const text = b.favours === 'you' ? `A term in your favour was removed: ${bare(b.title)}.` : b.severity === 'green' ? `OK-rated term no longer present: ${b.title}.` : `Risk removed: ${b.title}.`;
    out.push({ kind: 'removed', effect: effectOf(w), weight: w, text, ruleId: b.ruleId, category: b.category, finding: b });
  }
  return out;
}

// ---------- the comparison ----------

export interface Change {
  id: string;
  kind: 'modified' | 'added' | 'removed';
  before: Clause | null;
  after: Clause | null;
  match: AlignedPair['match'];
  /** Set when the clause kept its wording lineage but got a new number. */
  renumberedFrom?: string;
  ops: Op[];
  deltas: RiskDelta[];
  verdict: Verdict;
  /** Both better and worse deltas inside one clause; the verdict is the net. */
  mixed: boolean;
  /** Optional AI explanation; only present after it passed the quote and number checks. */
  ai?: { explanation: string; quote: string };
}

export interface Comparison {
  parties: Party[];
  you: Party | null;
  other: Party | null;
  changes: Change[];
  counts: Record<Verdict, number>;
  unchanged: number;
  renumbered: { from: string; to: string }[];
  /** Word diff of the preamble (title, parties, dates) when it differs; not counted as a clause change. */
  preamble: Op[] | null;
  risk: { before: number; after: number; beforeLabel: string; afterLabel: string };
  summary: string;
  /** Full normalised text of both versions (used to verify numbers in AI explanations). */
  textBefore: string;
  textAfter: string;
}

/** "worse for you" with a party selected; "riskier" in a neutral review. */
export function verdictLabel(v: Verdict, you: Party | null): string {
  if (v === 'neutral') return 'Neutral';
  if (you) return v === 'worse' ? 'Worse for you' : 'Better for you';
  return v === 'worse' ? 'Riskier' : 'Safer';
}

export function summarise(counts: Record<Verdict, number>, risk: { before: number; after: number }, you: Party | null): string {
  const n = counts.worse + counts.better + counts.neutral;
  if (!n) return `No clause-level changes found between the two versions; risk index ${risk.before} → ${risk.after}.`;
  const worse = you ? 'worse for you' : 'riskier';
  const better = you ? 'better' : 'safer';
  return `${you ? 'Their' : 'The'} revision made ${n} change${n === 1 ? '' : 's'}: ${counts.worse} ${worse}, ${counts.better} ${better}, ${counts.neutral} neutral; risk index ${risk.before} → ${risk.after}.`;
}

export function compareVersions(rawBefore: string, rawAfter: string, youName?: string | null): Comparison {
  const A = prepare(rawBefore);
  const B = prepare(rawAfter);
  const parties = B.parties.length ? B.parties : A.parties;
  const pick = (ps: Party[]) => ps.find((p) => p.name === youName) ?? null;
  const you = pick(parties);
  const ctxA = makeContext(A.parties, pick(A.parties));
  const ctxB = makeContext(B.parties, pick(B.parties));
  const fA = runRules(A.clauses, ctxA);
  const fB = runRules(B.clauses, ctxB);

  const changes: Change[] = [];
  const renumbered: { from: string; to: string }[] = [];
  let unchanged = 0;
  let preamble: Op[] | null = null;
  const body = (cs: Clause[]) => cs.filter((c) => c.id !== '0');
  const preA = A.clauses.find((c) => c.id === '0')?.text ?? '';
  const preB = B.clauses.find((c) => c.id === '0')?.text ?? '';
  if (preA !== preB) preamble = diffClause(preA, preB);

  for (const p of alignClauses(body(A.clauses), body(B.clauses))) {
    const moved = p.before && p.after && p.before.id !== p.after.id;
    if (moved) renumbered.push({ from: p.before!.id, to: p.after!.id });
    if (p.before && p.after && p.before.text === p.after.text) {
      unchanged++;
      continue;
    }
    const deltas = riskDeltas(p.before ? fA.filter((f) => f.clauseId === p.before!.id) : [], p.after ? fB.filter((f) => f.clauseId === p.after!.id) : [], you);
    const net = deltas.reduce((n, d) => n + d.weight, 0);
    changes.push({
      id: `c${changes.length + 1}`,
      kind: !p.before ? 'added' : !p.after ? 'removed' : 'modified',
      before: p.before,
      after: p.after,
      match: p.match,
      renumberedFrom: moved ? p.before!.id : undefined,
      ops: diffClause(p.before?.text ?? '', p.after?.text ?? ''),
      deltas,
      verdict: effectOf(net),
      mixed: deltas.some((d) => d.effect === 'worse') && deltas.some((d) => d.effect === 'better'),
    });
  }

  const counts: Record<Verdict, number> = { worse: 0, better: 0, neutral: 0 };
  for (const c of changes) counts[c.verdict]++;
  const sA = score(fA);
  const sB = score(fB);
  const risk = { before: sA.index, after: sB.index, beforeLabel: sA.label, afterLabel: sB.label };
  return { parties, you, other: ctxB.other ?? ctxA.other, changes, counts, unchanged, renumbered, preamble, risk, summary: summarise(counts, risk, you), textBefore: A.text, textAfter: B.text };
}

// ---------- exports: e-mail draft and tracked-changes .docx ----------

/** "4.3 (was 4.2)" / "4.2 (new)" / "5.2 (deleted)". */
export function changeRef(c: Change): string {
  if (c.kind === 'added') return `${c.after!.id} (new)`;
  if (c.kind === 'removed') return `${c.before!.id} (deleted)`;
  return c.renumberedFrom ? `${c.after!.id} (was ${c.renumberedFrom})` : c.after!.id;
}

const NO_RULE_NOTE = 'No rule-detected risk change; read the new wording.';
const list = (ids: string[]) => (ids.length <= 1 ? ids.join('') : `${ids.slice(0, -1).join(', ')} and ${ids[ids.length - 1]}`);

/** Reply to the counterparty's revision: accepts the improvements, pushes back on what got worse. Deterministic. */
export function compareEmail(cmp: Comparison): string {
  const worse = cmp.changes.filter((c) => c.verdict === 'worse');
  const better = cmp.changes.filter((c) => c.verdict === 'better');
  const neutral = cmp.changes.filter((c) => c.verdict === 'neutral');
  const points = worse.map((c, i) => {
    const what = c.deltas.filter((d) => d.effect === 'worse').map((d) => d.text).join(' ');
    const fix = c.deltas.find((d) => d.effect === 'worse' && d.finding.suggestion && c.after)?.finding.suggestion;
    const ask = fix ? `Proposed wording: "${fix}"` : c.kind === 'added' ? 'We ask that this new clause be deleted.' : c.kind === 'removed' ? `We ask that the deleted clause be restored: "${c.before!.text}"` : `We ask that the previous wording be restored: "${c.before!.text}"`;
    return `${i + 1}. Clause ${changeRef(c)} (${(c.after ?? c.before)!.heading}) — ${what}\n   ${ask}`;
  });
  const lines = [
    'Subject: Comments on your revised draft',
    '',
    `Dear ${cmp.other ? `${cmp.other.name} team` : 'colleagues'},`,
    '',
    `Thank you for the revised draft. We compared it with the previous version clause by clause${cmp.you ? ` from the ${cmp.you.name}'s side` : ''} and found ${cmp.changes.length} change${cmp.changes.length === 1 ? '' : 's'}.`,
    '',
    better.length ? `We appreciate and accept the changes to clause${better.length === 1 ? '' : 's'} ${list(better.map(changeRef))}.` : '',
    better.length ? '' : '',
    worse.length ? `We cannot accept the following change${worse.length === 1 ? '' : 's'} as drafted:` : 'We have no objection to the changes in this version.',
    '',
    ...points,
    points.length ? '' : '',
    neutral.length ? `We also noted wording changes in clause${neutral.length === 1 ? '' : 's'} ${list(neutral.map(changeRef))} and are reviewing them.` : '',
    neutral.length ? '' : '',
    'We would be glad to discuss these points at your convenience.',
    '',
    'Kind regards,',
  ];
  return lines.filter((l, i, arr) => !(l === '' && arr[i - 1] === '')).join('\n');
}

/** Plain-text change list (clipboard / notes). */
export function changeList(cmp: Comparison): string {
  return [cmp.summary, '', ...cmp.changes.map((c) => `Clause ${changeRef(c)} — ${verdictLabel(c.verdict, cmp.you)}: ${c.deltas.map((d) => d.text).join(' ') || NO_RULE_NOTE}`)].join('\n');
}

/**
 * The change list in the shape the existing .docx / .html exporters take: the counterparty's edits become real
 * tracked changes, and the verdict and risk deltas are the note line under each clause.
 */
export function comparisonRedline(cmp: Comparison): RedlinedClause[] {
  return cmp.changes.map((c) => ({
    clause: (c.after ?? c.before)!,
    revised: c.after?.text ?? '',
    ops: c.ops,
    findings: [],
    label: `Clause ${changeRef(c)} — ${(c.after ?? c.before)!.heading} — ${verdictLabel(c.verdict, cmp.you)}`,
    notes: [...(c.deltas.length ? c.deltas.map((d) => d.text) : [NO_RULE_NOTE]), ...(c.ai ? [`AI explanation (quote and numbers checked): ${c.ai.explanation}`] : [])],
  }));
}

// ---------- optional AI: explain the deltas, nothing else ----------

export interface ExplainMeta {
  model?: string;
  proposed: number;
  kept: number;
  rejected: { clause: string; reason: 'unknown-change' | 'quote-not-found' | 'quote-too-short' | 'unsupported-numbers'; detail: string }[];
  redactions: number;
  partiesMasked: number;
  error?: string;
}

/** What leaves the browser: only the changed clauses, redacted with the same placeholders as a normal scan. */
export function buildExplainRequest(cmp: Comparison): { req: CompareAiRequest; map: Record<string, string>; redactions: number } {
  const map: Record<string, string> = {};
  let redactions = 0;
  const names = [...detectPartyNames(cmp.textBefore), ...detectPartyNames(cmp.textAfter)].filter((p, i, arr) => arr.findIndex((q) => q.name === p.name) === i).slice(0, 8);
  const mask = (s: string) => {
    const r = redact(s, map, names);
    redactions += r.count;
    return r.text;
  };
  const req: CompareAiRequest = {
    mode: 'compare',
    you: cmp.you ? { name: cmp.you.name, side: cmp.you.side } : null,
    other: cmp.other ? { name: cmp.other.name, side: cmp.other.side } : null,
    changes: cmp.changes.map((c) => ({
      id: c.id,
      clauseId: (c.after ?? c.before)!.id,
      heading: (c.after ?? c.before)!.heading,
      before: mask(c.before?.text ?? ''),
      after: mask(c.after?.text ?? ''),
      verdict: c.verdict,
      deltas: c.deltas.map((d) => d.text),
    })),
  };
  return { req, map, redactions };
}

/**
 * Apply AI explanations to the changes. Same firewall as a scan: the quote must exist verbatim in the changed
 * clause, and every number in the explanation must be in one of the two versions or in the rule deltas.
 * The AI text never changes a verdict or a delta. Pure function (unit tested).
 */
export function applyExplanations(cmp: Comparison, ai: CompareAiResponse, map: Record<string, string>): { changes: Change[]; kept: number; rejected: ExplainMeta['rejected'] } {
  const changes = cmp.changes.map((c) => ({ ...c, ai: undefined as Change['ai'] }));
  const rejected: ExplainMeta['rejected'] = [];
  const contract = `${cmp.textBefore}\n${cmp.textAfter}`;
  let kept = 0;
  for (const e of ai.explanations ?? []) {
    const c = changes.find((x) => x.id === e.id);
    if (!c) {
      rejected.push({ clause: '?', reason: 'unknown-change', detail: String(e.id) });
      continue;
    }
    if (c.ai) continue;
    const ref = changeRef(c);
    const quote = restore(e.quote ?? '', map);
    const explanation = restore(e.explanation ?? '', map).trim();
    const loc = locateQuote(quote, [c.after, c.before].filter((x): x is Clause => Boolean(x)));
    if (!loc || !explanation) {
      rejected.push({ clause: ref, reason: quoteLongEnough(quote) ? 'quote-not-found' : 'quote-too-short', detail: quote });
      continue;
    }
    const ids = [c.before?.id, c.after?.id].filter(Boolean).join('.');
    const bad = unsupportedNumbers(explanation, contract, c.deltas.map((d) => d.text).join(' '), ids);
    if (bad.length) {
      rejected.push({ clause: ref, reason: 'unsupported-numbers', detail: bad.join(', ') });
      continue;
    }
    c.ai = { explanation, quote: loc.exact };
    kept++;
  }
  return { changes, kept, rejected };
}

/** Ask the AI to explain the deltas. On any failure the comparison is returned unchanged with the reason. */
export async function explainChanges(cmp: Comparison, callAi: (req: CompareAiRequest) => Promise<CompareAiResponse>): Promise<{ changes: Change[]; meta: ExplainMeta }> {
  const { req, map, redactions } = buildExplainRequest(cmp);
  const meta: ExplainMeta = { proposed: 0, kept: 0, rejected: [], redactions, partiesMasked: Object.keys(map).filter((k) => /^\[PARTY_[A-H]\]$/.test(k)).length };
  if (!req.changes.length) return { changes: cmp.changes, meta };
  try {
    const ai = await callAi(req);
    const applied = applyExplanations(cmp, ai, map);
    return { changes: applied.changes, meta: { ...meta, model: ai.model, proposed: ai.explanations?.length ?? 0, kept: applied.kept, rejected: applied.rejected } };
  } catch (e) {
    return { changes: cmp.changes, meta: { ...meta, error: e instanceof Error ? e.message : String(e) } };
  }
}
