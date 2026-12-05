export type Severity = 'red' | 'amber' | 'green';
export type Side = 'provider' | 'customer';

export const CATEGORIES = [
  'Penalties',
  'Payment',
  'FX & Currency',
  'Liability',
  'IP',
  'Termination',
  'Renewal',
  'Unilateral changes',
  'Exclusivity',
  'Data & Privacy',
  'Jurisdiction',
  'Other',
] as const;
export type Category = (typeof CATEGORIES)[number];

export interface Clause {
  id: string; // "4.2"
  heading: string; // nearest section heading, e.g. "Delivery"
  text: string;
  start: number; // char offset in full document text
}

export interface Party {
  name: string; // defined term, e.g. "Supplier"
  side: Side | null;
}

export type Source = 'rule' | 'ai' | 'rule+ai';

export interface Finding {
  id: string;
  ruleId?: string;
  source: Source;
  clauseId: string;
  category: Category;
  severity: Severity;
  title: string;
  quote: string; // verbatim text from the clause
  explanation: string;
  suggestion: string; // replacement text for `quote` ('' = no redline)
  confidence: number; // 0..1
  verified: boolean; // quote found verbatim in the contract
  favours: 'you' | 'them' | 'neutral';
  /** Rule findings only: the side the sentence burdens ('both' = mutual, null = could not be resolved). Used by the version comparison. */
  hurts?: Side | 'both' | null;
}

export interface RejectedClaim {
  title: string;
  quote: string;
  /** Why the quote check dropped it. */
  reason: 'not-found' | 'too-short';
}

export interface AnalysisMeta {
  mode: 'ai' | 'offline';
  model?: string;
  offlineReason?: string;
  aiProposed: number;
  aiVerified: number;
  aiRejected: RejectedClaim[];
  /** AI rewrites of rule explanations: kept, or reverted to the rule text because they contained numbers not in the clause. */
  explanationsKept: number;
  explanationsReverted: { title: string; clauseId: string; numbers: number[] }[];
  redactions: number;
  /** Party names (preamble definitions) replaced with [PARTY_A]… before the AI call. */
  partiesMasked: number;
  /** Language guard result; `warning` is set when the document does not look English. */
  language: { code: string; name: string; english: boolean };
  languageWarning?: string;
  /** Present only in the one-click demo: a fabricated claim pushed through the real quote check to show it working. */
  guardDemo?: { title: string; quote: string; rejected: boolean; reason: string };
  /** Present when the AI response was a recorded real run replayed from docs/eval/ai-responses.json (no live call). */
  recorded?: { at: string; label: string };
  ms: number;
}

export interface Analysis {
  clauses: Clause[];
  parties: Party[];
  you: Party | null;
  findings: Finding[];
  summary: string;
  negotiationEmail: string;
  meta: AnalysisMeta;
}
