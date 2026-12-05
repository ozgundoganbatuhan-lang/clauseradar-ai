import { makeContext, runRules } from './rules';
import { score } from './score';
import type { Analysis, Finding } from './types';

/**
 * "What if we rewrite it?" The user edits one clause; the deterministic rule engine re-scores THAT clause and the
 * risk index is recomputed. Rule engine only: no AI call. AI-only findings on the clause are kept only while their
 * quote is still verbatim in the edited text.
 */
export interface WhatIf {
  before: { index: number; label: string; clause: Finding[] };
  after: { index: number; label: string; clause: Finding[] };
  /** AI findings on this clause whose quote is gone after the edit (not re-checked: no AI call). */
  droppedAi: number;
  changed: boolean;
}

export function rescoreClause(analysis: Analysis, clauseId: string, text: string): WhatIf {
  const clause = analysis.clauses.find((c) => c.id === clauseId);
  const old = analysis.findings.filter((f) => f.clauseId === clauseId);
  const b = score(analysis.findings);
  if (!clause) return { before: { index: b.index, label: b.label, clause: old }, after: { index: b.index, label: b.label, clause: old }, droppedAi: 0, changed: false };
  const edited = { ...clause, text: text.replace(/\s+/g, ' ').trim() };
  const ctx = makeContext(analysis.parties, analysis.you);
  const fresh = runRules([edited], ctx).map((f, i) => ({ ...f, id: `w${i + 1}` }));
  const keptAi = old.filter((f) => f.source === 'ai' && edited.text.includes(f.quote.replace(/\s+/g, ' ')));
  const droppedAi = old.filter((f) => f.source === 'ai').length - keptAi.length;
  const now = [...fresh, ...keptAi];
  const a = score([...analysis.findings.filter((f) => f.clauseId !== clauseId), ...now]);
  return { before: { index: b.index, label: b.label, clause: old }, after: { index: a.index, label: a.label, clause: now }, droppedAi, changed: edited.text !== clause.text.replace(/\s+/g, ' ').trim() };
}

/** One click: put a finding's counter-proposal in place of its quote. Returns the text unchanged if the quote is not in it. */
export function applyCounter(text: string, f: Pick<Finding, 'quote' | 'suggestion'>): string {
  if (!f.suggestion) return text;
  const i = text.indexOf(f.quote);
  return i < 0 ? text : text.slice(0, i) + f.suggestion + text.slice(i + f.quote.length);
}

export const tally = (fs: Finding[]) => ({ red: fs.filter((f) => f.severity === 'red').length, amber: fs.filter((f) => f.severity === 'amber').length, green: fs.filter((f) => f.severity === 'green').length });
