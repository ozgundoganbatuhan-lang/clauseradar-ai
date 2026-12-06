import { useMemo } from 'react';
import { buildChecklist } from '../engine/checklist';
import { extractDeadlines } from '../engine/deadlines';
import type { Analysis } from '../engine/types';

/**
 * "Before you sign" checklist. `preview` renders it on screen inside the preview dialog; otherwise it is the print-only
 * copy, hidden on screen and shown by the print stylesheet when printing it.
 */
export function Checklist({ analysis, docName, disclaimer, preview = false }: { analysis: Analysis; docName: string; disclaimer: string; preview?: boolean }) {
  const list = useMemo(() => {
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return buildChecklist(analysis, extractDeadlines(analysis.clauses, today));
  }, [analysis]);
  const H = preview ? 'h3' : 'h2';
  return (
    <section className={preview ? 'checklist-preview' : 'checklist-print'} data-testid={preview ? 'checklist-preview' : 'checklist'} aria-label="Before you sign checklist">
      {preview ? <h2 className="cl-title" id="cl-title">Before you sign: {docName}</h2> : <h1>Before you sign: {docName}</h1>}
      <p className="cl-meta">
        ClauseRadar checklist{analysis.you ? ` · reviewed as the ${analysis.you.name}` : ''} · {new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}. Dates assume the contract starts today.
      </p>
      {list.sections.map((s) => (
        <div key={s.id} className="cl-section">
          <H>{s.title}</H>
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
        <H>Always</H>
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
