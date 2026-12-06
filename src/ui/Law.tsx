import { createContext, useContext } from 'react';
import { LAW, LAW_DISCLAIMER, lawFor, patternOnly, type Citation, type LawContext } from '../engine/law';

/** The contract's governing law, provided once by the report so every card filters the same way. */
export const LawCtx = createContext<LawContext | undefined>(undefined);

const pretty = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : iso);

function Line({ c }: { c: Citation }) {
  return (
    <p className="law-line">
      {c.jurisdiction && <span className="law-j">{c.jurisdiction}</span>} <b>{c.instrument}</b>
      {c.article && c.article !== 'n/a' ? `, ${c.article}` : ''}{' '}
      {/medium/i.test(c.confidence) && (
        <span className="law-verify" data-testid="law-verify" title="Cited from established secondary sources, not re-read on the official site today">
          Check with a lawyer
        </span>
      )}{' '}
      <a href={c.url} target="_blank" rel="noopener noreferrer" className="law-link">
        official text<span className="sr-only"> (opens in a new tab)</span> ↗
      </a>
      <span className="law-scope">
        {c.scope} <span className="law-date">Checked {pretty(c.verified_on)}.</span>
      </span>
    </p>
  );
}

/**
 * "Relevant law to check" under a finding. Entries come only from docs/legal/citations.json (high/medium, official
 * link), filtered to the contract's governing law; the first is shown, the rest sit behind "more".
 */
export function Law({ keys, quote = '' }: { keys: (string | undefined)[]; quote?: string }) {
  const ctx = useContext(LawCtx);
  const list = lawFor(keys, LAW, ctx, quote);
  if (!list.length) {
    if (!patternOnly(keys)) return null;
    return (
      <p className="law law-none" data-testid="law-none">
        <span className="law-tag">Contract pattern</span> no statute mapped: this is a commercial point, not a legal rule.
      </p>
    );
  }
  const first = list.slice(0, 2);
  const rest = list.slice(2);
  return (
    <div className="law" data-testid="law">
      <p className="law-head">
        <span className="law-tag">Relevant law to check</span>
      </p>
      {first.map((c, i) => (
        <Line key={i} c={c} />
      ))}
      {rest.length > 0 && (
        <details className="law-more">
          <summary>
            {rest.length} more reference{rest.length === 1 ? '' : 's'}
          </summary>
          {rest.map((c, i) => (
            <Line key={i} c={c} />
          ))}
        </details>
      )}
      <p className="law-note">{LAW_DISCLAIMER}</p>
    </div>
  );
}

/** One line above the findings: which governing law the references were filtered for. */
export function LawScope() {
  const ctx = useContext(LawCtx);
  if (!ctx) return null;
  return (
    <p className="hint law-scope-note" data-testid="law-scope">
      <b>Relevant law:</b> {ctx.notes.join(' ')} {LAW_DISCLAIMER}
    </p>
  );
}
