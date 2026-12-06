import { spot, type Spot } from './spotter';
import type { Clause } from './types';

/**
 * Held-out CUAD test results of the clause spotter: ONE run on 6 Dec 2026, spotter hash 1eddcb07567d, logged in
 * docs/eval/cuad-test-runs.jsonl. Kept outside spotter.ts so that hash still identifies the rules that were tested.
 * Precision is strict: a spot counts only when it overlaps an expert span of its own category.
 */
export interface SpotScore { spans: number; found: number; recall: number | null; flags: number; onTarget: number; precision: number | null }

export const SPOT_TEST: Record<string, SpotScore> = {
  'Anti-Assignment': { spans: 42, found: 31, recall: 73.8, flags: 39, onTarget: 34, precision: 87.2 },
  'License Grant': { spans: 31, found: 22, recall: 71.0, flags: 28, onTarget: 21, precision: 75.0 },
  Insurance: { spans: 22, found: 15, recall: 68.2, flags: 25, onTarget: 15, precision: 60.0 },
  'Warranty Duration': { spans: 25, found: 14, recall: 56.0, flags: 25, onTarget: 14, precision: 56.0 },
  'Audit Rights': { spans: 28, found: 15, recall: 53.6, flags: 31, onTarget: 14, precision: 45.2 },
  'Post-Termination Services': { spans: 17, found: 4, recall: 23.5, flags: 15, onTarget: 4, precision: 26.7 },
  'Rofr/Rofo/Rofn': { spans: 13, found: 1, recall: 7.7, flags: 3, onTarget: 1, precision: 33.3 },
  'No-Solicit Of Employees': { spans: 3, found: 3, recall: 100, flags: 3, onTarget: 3, precision: 100 },
  'Joint Ip Ownership': { spans: 2, found: 1, recall: 50, flags: 1, onTarget: 1, precision: 100 },
  'Source Code Escrow': { spans: 0, found: 0, recall: null, flags: 0, onTarget: 0, precision: null },
  'Non-Disparagement': { spans: 0, found: 0, recall: null, flags: 1, onTarget: 0, precision: 0 },
  // Dropped after the test run (0 test spans found): shown in "What we did not check" instead.
  'Volume Restriction': { spans: 8, found: 0, recall: 0, flags: 9, onTarget: 0, precision: 0 },
  'Third Party Beneficiary': { spans: 3, found: 0, recall: 0, flags: 1, onTarget: 0, precision: 0 },
};

/** Not shipped: found none of their test spans. */
export const DROPPED = new Set(['Volume Restriction', 'Third Party Beneficiary']);

/** Shipped with a "low confidence" label: test recall < 50%, test precision < 40%, or fewer than 5 test spans. */
export const LOW_CONFIDENCE = new Set<string>(
  Object.entries(SPOT_TEST)
    .filter(([k, v]) => !DROPPED.has(k) && (v.spans < 5 || (v.recall ?? 0) < 50 || (v.precision ?? 0) < 40))
    .map(([k]) => k),
);

/** What the UI shows: spotter output minus dropped categories. */
export function reviewPoints(clauses: Clause[]): Spot[] {
  return spot(clauses).filter((s) => !DROPPED.has(s.cuad));
}

/** "test: recall 74% · precision 87% (42 spans)" or the reason it is low confidence. */
export function scoreLine(cuad: string): string {
  const v = SPOT_TEST[cuad];
  if (!v) return '';
  if (v.spans < 5) return `only ${v.spans} expert span${v.spans === 1 ? '' : 's'} in the CUAD test set — too few to measure`;
  return `CUAD test: recall ${Math.round(v.recall ?? 0)}% · precision ${Math.round(v.precision ?? 0)}% (${v.spans} expert spans)`;
}
