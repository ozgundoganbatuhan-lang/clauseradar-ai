import { useMemo, useState } from 'react';
import { extractDeadlines, toIcs } from '../engine/deadlines';
import type { Clause } from '../engine/types';

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const pretty = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Deadline & obligation calendar: dates and periods read from the contract, exportable as .ics reminders. On-device only. */
export function Deadlines({ clauses, docName, disclaimer, onClause }: { clauses: Clause[]; docName: string; disclaimer: string; onClause: (id: string) => void }) {
  const [start, setStart] = useState(todayIso);
  const items = useMemo(() => extractDeadlines(clauses, start), [clauses, start]);
  const dated = items.filter((d) => d.date).length;
  const download = () => {
    const ics = toIcs(docName, items, disclaimer);
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `clauseradar-deadlines-${docName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)}.ics` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div className="deadlines" data-testid="deadlines">
      <div className="panel-actions">
        <label className="dl-start">
          Contract start date
          <input type="date" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} data-testid="deadline-start" />
        </label>
        <button className="btn primary" onClick={download} disabled={!dated} data-testid="download-ics">
          Add {dated} reminder{dated === 1 ? '' : 's'} to calendar (.ics)
        </button>
      </div>
      <p className="hint">Read from the contract text on this device; nothing is uploaded. Dates assume the start date above: check them against the signed contract. Not legal advice.</p>
      {!items.length && <p className="muted">No dates or periods found in this contract.</p>}
      <ol className="dl-list">
        {items.map((d) => (
          <li key={d.id} className={`dl-item ${d.kind}`} data-testid="deadline" data-kind={d.kind} data-clause={d.clauseId}>
            <div className="dl-when">{d.date ? <b data-testid="deadline-date">{pretty(d.date)}</b> : <span className="muted">Rolling</span>}</div>
            <div className="dl-body">
              <p className="dl-title">
                <button className="clause-ref mono" onClick={() => onClause(d.clauseId)} aria-label={`Show clause ${d.clauseId} in the contract`}>
                  §{d.clauseId}
                </button>{' '}
                {d.title}
              </p>
              <blockquote>“{d.quote}”</blockquote>
              <p className="hint">{d.note}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
