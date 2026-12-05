import data from './precedents.json';
import { daysIn, monthsIn, yearsIn } from './rules';
import type { Finding } from './types';

/**
 * "Market check": how a flagged clause compares with real contracts. Data: CUAD v1 (510 commercial contracts from
 * public US SEC filings, expert-annotated; CC BY 4.0), pre-computed by scripts/build-precedents.mjs. Deterministic,
 * offline, no AI. It describes what is common in that dataset, not what is fair or legal where you are.
 */
export interface Precedent {
  /** One sentence for the finding card. */
  text: string;
  /** Contracts the comparison is based on. */
  n: number;
  kind: 'value' | 'prevalence';
  /** For value checks: share (0-100) of CUAD values strictly below and strictly above this contract's value. */
  below?: number;
  above?: number;
  median?: number;
}

type MetricKey = keyof typeof data.metrics;
/** Below this many contracts a distribution is too thin to quote (the non-compete and cap-in-months series are, so they fall back to prevalence). */
const MIN_N = 50;

const CATEGORY: Record<string, string> = {
  'ld-uncapped': 'Liquidated Damages',
  'liability-uncapped': 'Uncapped Liability',
  'liability-cap': 'Cap On Liability',
  'liability-cap-low': 'Cap On Liability',
  'termination-convenience': 'Termination For Convenience',
  'auto-renew': 'Renewal Term',
  'renewal-option': 'Renewal Term',
  'non-compete': 'Non-Compete',
  exclusivity: 'Exclusivity',
  'no-solicit-customers': 'No-Solicit Of Customers',
  'ip-assignment': 'Ip Ownership Assignment',
  'ip-preexisting': 'Ip Ownership Assignment',
  'minimum-commitment': 'Minimum Commitment',
  'change-of-control': 'Change Of Control',
  'most-favoured': 'Most Favored Nation',
  'no-challenge': 'Covenant Not To Sue',
};

const LABEL: Record<string, string> = {
  'Liquidated Damages': 'a liquidated-damages clause',
  'Uncapped Liability': 'uncapped liability for at least one side',
  'Cap On Liability': 'a liability cap or exclusion',
  'Termination For Convenience': 'a termination-for-convenience right',
  'Renewal Term': 'a renewal term',
  'Non-Compete': 'a non-compete',
  Exclusivity: 'an exclusivity clause',
  'No-Solicit Of Customers': 'a no-solicit-of-customers clause',
  'Ip Ownership Assignment': 'an IP ownership assignment',
  'Minimum Commitment': 'a minimum commitment',
  'Change Of Control': 'a change-of-control clause',
  'Most Favored Nation': 'a most-favoured-customer clause',
  'Covenant Not To Sue': 'a covenant not to sue / not to challenge',
};

function shortestNotice(s: string): number | null {
  const d = daysIn(s).filter((x) => x > 0 && x <= 730);
  if (d.length) return Math.min(...d);
  const m = monthsIn(s).filter((x) => x > 0 && x <= 24);
  return m.length ? Math.min(...m) * 30 : null;
}

function valueOf(f: Finding): { key: MetricKey; value: number; unit: string; noun: string } | null {
  const q = f.quote;
  if (f.ruleId === 'auto-renew') {
    const v = shortestNotice(q);
    return v ? { key: 'renewalNoticeDays', value: v, unit: 'day', noun: 'notice period to stop a renewal' } : null;
  }
  if (f.ruleId === 'termination-convenience' && !/cure|breach/i.test(q)) {
    const v = shortestNotice(q);
    return v ? { key: 'convenienceNoticeDays', value: v, unit: 'day', noun: 'notice period for termination without cause' } : null;
  }
  if (f.ruleId === 'non-compete' && /after|following|thereafter|termination|expir/i.test(q)) {
    const y = yearsIn(q).filter((x) => x > 0 && x <= 10);
    const m = monthsIn(q).filter((x) => x > 0 && x <= 60);
    const v = y.length ? y[0] * 12 : m.length ? m[0] : null;
    return v ? { key: 'nonCompetePostTermMonths', value: v, unit: 'month', noun: 'post-term non-compete' } : null;
  }
  return null;
}

const pctOf = (a: number, b: number) => Math.round((100 * a) / b);

export function precedentFor(f: Finding): Precedent | null {
  if (!f.ruleId || (f.severity === 'green' && f.favours !== 'you')) return null;
  const v = valueOf(f);
  if (v) {
    const m = data.metrics[v.key];
    const vals = m.values;
    if (vals.length >= MIN_N) {
      const below = pctOf(vals.filter((x) => x < v.value).length, vals.length);
      const above = pctOf(vals.filter((x) => x > v.value).length, vals.length);
      const median = vals[Math.floor((vals.length - 1) / 2)];
      const fmt = (n: number) => `${n} ${v.unit}${n === 1 ? '' : 's'}`;
      const where =
        below >= 50 ? `longer than in ${below}% of them` : above >= 50 ? `shorter than in ${above}% of them` : 'close to the middle of the range';
      return {
        kind: 'value',
        n: vals.length,
        below,
        above,
        median,
        text: `Market check: ${vals.length} CUAD contracts state a ${v.noun}; this one (${fmt(v.value)}) is ${where} (median ${fmt(median)}).`,
      };
    }
  }
  const cat = CATEGORY[f.ruleId];
  if (!cat) return null;
  const count = (data.prevalence as Record<string, number>)[cat];
  if (!count) return null;
  return {
    kind: 'prevalence',
    n: data.contracts,
    text: `Market check: ${count} of ${data.contracts} CUAD contracts (${pctOf(count, data.contracts)}%) contain ${LABEL[cat]}.`,
  };
}

export const PRECEDENT_SOURCE = 'CUAD v1: 510 commercial contracts from public US SEC filings, expert-annotated (The Atticus Project, CC BY 4.0). Shows what is common there, not what is fair or legal for you.';
