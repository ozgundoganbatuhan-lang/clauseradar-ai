import { useMemo, useState } from 'react';
import { applyCounter, rescoreClause, tally } from '../engine/whatif';
import type { Analysis, Finding } from '../engine/types';

const counts = (t: { red: number; amber: number; green: number }) => `${t.red} high · ${t.amber} negotiate · ${t.green} ok`;

/** Live redline sandbox for one clause: edit it (or apply the counter-proposal) and the rule engine re-scores it instantly. */
export function WhatIf({ analysis, finding, onClose }: { analysis: Analysis; finding: Finding; onClose: () => void }) {
  const original = analysis.clauses.find((c) => c.id === finding.clauseId)?.text ?? '';
  const [text, setText] = useState(original);
  const r = useMemo(() => rescoreClause(analysis, finding.clauseId, text), [analysis, finding.clauseId, text]);
  const b = tally(r.before.clause);
  const a = tally(r.after.clause);
  const delta = r.after.index - r.before.index;
  return (
    <div className="whatif" data-testid="whatif">
      <p className="whatif-label">
        <b>What if we rewrite §{finding.clauseId}?</b> <span className="muted">Rule engine only · no AI call · not saved to the report</span>
      </p>
      <textarea value={text} onChange={(e) => setText(e.target.value)} aria-label={`Edit clause ${finding.clauseId}`} data-testid="whatif-text" rows={5} />
      <div className="whatif-actions">
        {finding.suggestion && (
          <button className="btn primary" onClick={() => setText((t) => applyCounter(t, finding))} disabled={!text.includes(finding.quote)} data-testid="whatif-apply">
            Apply counter-proposal
          </button>
        )}
        <button className="btn ghost" onClick={() => setText(original)} disabled={text === original}>
          Reset
        </button>
        <button className="btn ghost" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="whatif-result" data-testid="whatif-result" aria-live="polite">
        <p>
          Risk index <b className="mono" data-testid="whatif-index">{r.before.index} → {r.after.index}</b>{' '}
          <span className={delta < 0 ? 'down' : delta > 0 ? 'up' : 'muted'}>{delta === 0 ? '(no change)' : `(${delta > 0 ? '+' : ''}${delta})`}</span>
        </p>
        <p>
          §{finding.clauseId}: <span data-testid="whatif-before">{counts(b)}</span> → <b data-testid="whatif-after">{counts(a)}</b>
        </p>
        {r.changed && (
          <ul className="whatif-flags">
            {r.after.clause.length ? r.after.clause.map((f) => (
              <li key={f.id} className={f.severity}>
                <i aria-hidden /> {f.title}
              </li>
            )) : <li className="green"><i aria-hidden /> No rule flags this clause any more.</li>}
          </ul>
        )}
        {r.droppedAi > 0 && <p className="hint">{r.droppedAi} AI finding{r.droppedAi === 1 ? '' : 's'} on this clause no longer match the text and are left out; the AI is not asked again.</p>}
        <p className="hint">The rules check patterns, not meaning: a lower score is not a guarantee that the new wording is safe.</p>
      </div>
    </div>
  );
}
