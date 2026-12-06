import { useMemo } from 'react';
import { coverage, type Basis } from '../engine/coverage';
import { LOW_CONFIDENCE, reviewPoints, scoreLine } from '../engine/spot-eval';
import { taxNotes } from '../engine/tax';
import type { Clause, Finding } from '../engine/types';
import { Law, LawScope } from './Law';

const BASIS: Record<Basis, string> = {
  cuad: 'CUAD-measured',
  rules: 'rule, not CUAD-measured',
  spotter: 'spotter, CUAD-measured',
  'spotter-low': 'spotter, low confidence',
  experimental: 'experimental, not evaluated',
};

/** Coverage map: review points, experimental tax checks, and the honest list of what the engine never looks at. */
export function Coverage({ clauses, findings, onClause }: { clauses: Clause[]; findings: Finding[]; onClause: (id: string) => void }) {
  const spots = useMemo(() => reviewPoints(clauses), [clauses]);
  const tax = useMemo(() => taxNotes(clauses), [clauses]);
  const map = useMemo(() => coverage(clauses, findings, spots, tax), [clauses, findings, spots, tax]);
  const ref = (id: string) => (
    <button key={id} className="clause-ref mono" onClick={() => onClause(id)} aria-label={`Show clause ${id} in the contract`}>
      §{id}
    </button>
  );
  const blind = map.notChecked;
  return (
    <div className="coverage" data-testid="coverage">
      <p className="hint">
        What this scan looked at, and what it did not. Review points and tax notes are pointers for a closer read: they never change the risk index. Not legal advice.
      </p>
      <LawScope />

      <h3 className="cov-h">
        Review points <span className="muted">({spots.length})</span>
      </h3>
      <p className="hint">11 more CUAD clause types, scored once on held-out CUAD contracts. Types marked “low confidence” missed most expert-marked clauses in that test, or had too few to measure.</p>
      {!spots.length && <p className="muted">None of these clause types found.</p>}
      <ul className="cov-list">
        {spots.map((s) => (
          <li key={s.id} className="cov-item" data-testid="spot" data-cuad={s.cuad} data-clause={s.clauseId}>
            <p className="cov-title">
              {ref(s.clauseId)} {s.title}
              {LOW_CONFIDENCE.has(s.cuad) && (
                <span className="badge low" data-testid="low-confidence">
                  low confidence
                </span>
              )}
            </p>
            <blockquote>“{s.quote}”</blockquote>
            <p className="why">{s.explanation}</p>
            <p className="hint cov-score">{scoreLine(s.cuad)}</p>
            <Law keys={[s.ruleId, s.cuad]} quote={s.quote} />
          </li>
        ))}
      </ul>

      <h3 className="cov-h" data-testid="tax-head">
        Tax <span className="badge exp">experimental — not evaluated</span> <span className="muted">({tax.length})</span>
      </h3>
      <p className="hint">CUAD has no tax labels, so these four patterns (withholding / gross-up, VAT allocation, tax indemnity, price inclusive or exclusive of tax) have no measured accuracy. Synthetic unit tests only.</p>
      {!tax.length && <p className="muted">No tax wording found by the experimental checks.</p>}
      <ul className="cov-list">
        {tax.map((t) => (
          <li key={t.id} className="cov-item" data-testid="tax-note" data-rule={t.ruleId}>
            <p className="cov-title">
              {ref(t.clauseId)} {t.title}
            </p>
            <blockquote>“{t.quote}”</blockquote>
            <p className="why">{t.explanation}</p>
            <Law keys={[t.ruleId]} quote={t.quote} />
          </li>
        ))}
      </ul>

      <h3 className="cov-h" data-testid="blind-head">
        What we did <em>not</em> check <span className="muted">({blind.length})</span>
      </h3>
      <ul className="cov-list blind">
        {blind.map((b) => (
          <li key={b.topic} className="cov-item" data-testid="blind-spot">
            <p className="cov-title">{b.topic}</p>
            <p className="hint">
              {b.why}
              {b.mentionedIn.length > 0 && <> This contract seems to touch on it in {b.mentionedIn.map((id, i) => [i ? ', ' : '', ref(id)])}.</>}
            </p>
            {b.law && <Law keys={b.law} />}
          </li>
        ))}
        {map.references.length > 0 && (
          <li className="cov-item" data-testid="references">
            <p className="cov-title">Documents the contract refers to</p>
            <p className="hint">{map.references.join(', ')}. If they were not part of the text you uploaded, nothing in them was read.</p>
          </li>
        )}
      </ul>

      <h3 className="cov-h">Checked</h3>
      <table className="cov-table" data-testid="checked">
        <tbody>
          {map.checked.map((c) => (
            <tr key={c.topic}>
              <th scope="row">{c.topic}</th>
              <td>{c.hits.length ? <>found in {c.hits.slice(0, 4).map((id, i) => [i ? ', ' : '', ref(id)])}</> : <span className="muted">nothing found</span>}</td>
              <td className="basis">{BASIS[c.basis]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
