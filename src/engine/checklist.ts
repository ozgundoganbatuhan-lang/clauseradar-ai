import type { Deadline } from './deadlines';
import { PLAIN } from './plain';
import type { Analysis } from './types';

/** "Before you sign" checklist, built only from the findings and the deadline calendar. No AI call. */
export interface ChecklistItem {
  clauseId: string;
  title: string;
  /** What to do or ask for. */
  action: string;
  quote: string;
}
export interface Checklist {
  sections: { id: 'fix' | 'push' | 'dates'; title: string; items: ChecklistItem[] }[];
  always: string[];
}

const short = (s: string, n = 220) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

export function buildChecklist(a: Analysis, deadlines: Deadline[]): Checklist {
  const item = (f: Analysis['findings'][number]): ChecklistItem => ({
    clauseId: f.clauseId,
    title: f.title,
    action: (f.ruleId && PLAIN[f.ruleId]?.ask) || (f.suggestion ? `Propose: “${short(f.suggestion)}”` : 'Ask the other side to explain or change this clause.'),
    quote: short(f.quote),
  });
  const fix = a.findings.filter((f) => f.severity === 'red').map(item);
  const push = a.findings.filter((f) => f.severity === 'amber').map(item);
  const dates = deadlines.map((d) => ({ clauseId: d.clauseId, title: d.date ? `${d.date}: ${d.title}` : d.title, action: d.note, quote: short(d.quote) }));
  return {
    sections: [
      { id: 'fix', title: `Fix before signing (${fix.length})`, items: fix },
      { id: 'push', title: `Push back if you can (${push.length})`, items: push },
      { id: 'dates', title: `Put in your calendar (${dates.length})`, items: dates },
    ],
    always: [
      'Check that the names, amounts and dates on the signed copy match what you agreed.',
      'Keep a signed copy, with every annex and schedule it refers to.',
      'For an important contract, ask a qualified lawyer to review it. This checklist is not legal advice.',
    ],
  };
}
