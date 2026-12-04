import type { Finding, Party } from './types';

/** Deterministic negotiation e-mail used offline (the AI version replaces it when available). */
export function offlineEmail(findings: Finding[], you: Party | null, other: Party | null): string {
  const asks = findings.filter((f) => f.severity !== 'green' && f.suggestion).sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'red' ? -1 : 1));
  const top = asks.slice(0, 6);
  const lines = top.map((f, i) => `${i + 1}. Clause ${f.clauseId} (${f.category}) — ${f.title}.\n   Proposed wording: "${f.suggestion}"`);
  return [
    `Subject: Proposed amendments to the draft agreement`,
    ``,
    `Dear ${other ? `${other.name} team` : 'colleagues'},`,
    ``,
    `Thank you for sharing the draft. We are keen to move forward and have reviewed it${you ? ` from the ${you.name}'s side` : ''}. Before signing, we would like to align on the following points so the agreement is balanced for both parties:`,
    ``,
    ...lines,
    ``,
    asks.length > top.length ? `We have a few smaller comments that we can share in a marked-up version.\n` : '',
    `We believe these changes reflect common market practice and would be happy to discuss them at your convenience.`,
    ``,
    `Kind regards,`,
  ]
    .filter((l, i, arr) => !(l === '' && arr[i - 1] === ''))
    .join('\n');
}

export function offlineSummary(findings: Finding[]): string {
  const red = findings.filter((f) => f.severity === 'red');
  const amber = findings.filter((f) => f.severity === 'amber');
  if (!red.length && !amber.length) return 'No significant risk patterns were detected by the rule engine. A human review is still recommended.';
  const cats = [...new Set(red.map((f) => f.category))];
  return `${red.length} high-risk and ${amber.length} medium-risk clauses detected${cats.length ? `, concentrated in: ${cats.join(', ')}` : ''}. Prioritise the red items before signing.`;
}
