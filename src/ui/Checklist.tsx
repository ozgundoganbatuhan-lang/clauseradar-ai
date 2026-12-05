import { useMemo } from 'react';
import { buildChecklist } from '../engine/checklist';
import { extractDeadlines } from '../engine/deadlines';
import type { Analysis } from '../engine/types';

/** Print-only "Before you sign" checklist. Hidden on screen; shown by the print stylesheet when printing it. */
export function Checklist({ analysis, docName, disclaimer }: { analysis: Analysis; docName: string; disclaimer: string }) {
  const list = useMemo(() => {
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return buildChecklist(analysis, extractDeadlines(analysis.clauses, today));
  }, [analysis]);
  return (
    <section className="checklist-print" data-testid="checklist" aria-label="Before you sign checklist">
      <h1>Before you sign: {docName}</h1>
      <p className="cl-meta">
        ClauseRadar checklist{analysis.you ? ` · reviewed as the ${analysis.you.name}` : ''} · {new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}. Dates assume the contract starts today.
      </p>
      {list.sections.map((s) => (
        <div key={s.id} className="cl-section">
          <h2>{s.title}</h2>
          {!s.items.length && <p>Nothing here.</p>}
          <ul>
            {s.items.map((it, i) => (
              <li key={i}>
                <span className="cl-box" aria-hidden>☐</span>
                <div>
                  <b>§{it.clauseId} {it.title}.</b> {it.action}
                  <q>{it.quote}</q>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div className="cl-section">
        <h2>Always</h2>
        <ul>
          {list.always.map((t) => (
            <li key={t}>
              <span className="cl-box" aria-hidden>☐</span>
              <div>{t}</div>
            </li>
          ))}
        </ul>
      </div>
      <p className="cl-foot">{disclaimer}</p>
    </section>
  );
}
