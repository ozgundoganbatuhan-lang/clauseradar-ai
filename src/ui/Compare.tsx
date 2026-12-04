import { useEffect, useMemo, useRef, useState } from 'react';
import { DISCLAIMER, prettyModel, type Doc } from '../App';
import type { CompareAiRequest, CompareAiResponse } from '../engine/ai-contract';
import { changeRef, compareEmail, compareVersions, comparisonRedline, explainChanges, sideBySide, verdictLabel, type Change, type ExplainMeta, type Verdict } from '../engine/compare';
import { redlineDocx, type Op } from '../engine/redline';

type Tab = 'changes' | 'email';
type Filter = 'all' | Verdict;
const TONE: Record<Verdict, string> = { worse: 'red', better: 'green', neutral: 'neutral' };
const REASON: Record<ExplainMeta['rejected'][number]['reason'], string> = {
  'unknown-change': 'it referred to a change that does not exist',
  'quote-not-found': 'its quote is not in the clause',
  'quote-too-short': 'its quote is too short to be specific',
  'unsupported-numbers': 'it mentioned numbers that are in neither version',
};

interface Props {
  before: Doc;
  after: Doc;
  initialYou: string | null;
  aiAvailable: boolean;
  callAi: (req: CompareAiRequest) => Promise<CompareAiResponse>;
  onRestart: () => void;
  onScanRevised: () => void;
}

export function Compare({ before, after, initialYou, aiAvailable, callAi, onRestart, onScanRevised }: Props) {
  const [you, setYou] = useState<string | null>(initialYou);
  const [tab, setTab] = useState<Tab>('changes');
  const [filter, setFilter] = useState<Filter>('all');
  const [copied, setCopied] = useState(false);
  const [explaining, setExplaining] = useState(false);
  const [ai, setAi] = useState<{ changes: Change[]; meta: ExplainMeta } | null>(null);

  const base = useMemo(() => compareVersions(before.text, after.text, you), [before.text, after.text, you]);
  const cmp = useMemo(() => (ai ? { ...base, changes: ai.changes } : base), [base, ai]);
  const [email, setEmail] = useState(() => compareEmail(base));
  // A different seat changes every verdict: start again from the rule-only result.
  const runId = useRef(0);
  useEffect(() => {
    runId.current++;
    setExplaining(false);
    setAi(null);
    setEmail(compareEmail(base));
    setFilter('all');
  }, [base]);

  const sample = Boolean(before.sample && after.sample);
  const shown = cmp.changes.filter((c) => filter === 'all' || c.verdict === filter);
  const riskTone = cmp.risk.after > cmp.risk.before ? 'red' : cmp.risk.after < cmp.risk.before ? 'green' : 'neutral';

  const explain = async () => {
    const token = ++runId.current;
    setExplaining(true);
    const out = await explainChanges(base, callAi);
    if (token !== runId.current) return; // the seat changed while waiting: that answer is for other verdicts
    setAi(out);
    setExplaining(false);
  };

  const downloadDocx = async () => {
    const blob = await redlineDocx(`ClauseRadar version comparison — ${before.name} → ${after.name}`, comparisonRedline(cmp), `${cmp.summary} Tracked changes show what the revised draft changed; the note under each clause is the rule engine's verdict${cmp.you ? ` from the ${cmp.you.name}'s side` : ''}. ${DISCLAIMER}`, 'Revised draft');
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: `clauseradar-compare-${slug(after.name)}.docx` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(email);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="results compare" data-testid="compare">
      <div className="results-head">
        <div>
          <p className="eyebrow">
            {sample && <span className="sample-tag">Fictional sample</span>} Compare versions
          </p>
          <h1 className="doc-title">What changed, and who it favours</h1>
          <p className="muted">
            <b>{before.name}</b> → <b>{after.name}</b> · {cmp.you ? <>from the <b>{cmp.you.name}</b>'s side</> : 'neutral review'} · offline rule engine{ai?.meta.model ? ` + ${prettyModel(ai.meta.model)} explanations` : ''}
          </p>
        </div>
        <div className="head-actions">
          <button className="btn ghost" onClick={onScanRevised} data-testid="scan-revised">
            Scan revised draft in full
          </button>
          <button className="btn ghost" onClick={onRestart}>
            New contract
          </button>
        </div>
      </div>

      <div className="cmp-seat">
        <span className="stat-label">Viewing as</span>
        <div className="chips" role="radiogroup" aria-label="Which party are you?">
          {cmp.parties.map((p) => (
            <button key={p.name} role="radio" aria-checked={you === p.name} className={`chip ${you === p.name ? 'on' : ''}`} onClick={() => setYou(p.name)} data-testid={`cmp-party-${p.name}`}>
              {p.name}
            </button>
          ))}
          <button role="radio" aria-checked={cmp.you === null} className={`chip ${cmp.you === null ? 'on' : ''}`} onClick={() => setYou(null)} data-testid="cmp-party-neutral">
            Neutral
          </button>
        </div>
      </div>

      <p className="cmp-summary" data-testid="compare-summary">
        {cmp.summary}
      </p>

      <div className="stats" data-testid="compare-stats">
        <div className={`stat risk ${riskTone}`}>
          <span className="stat-label">Risk index</span>
          <span className="stat-num">
            <b data-testid="risk-before">{cmp.risk.before}</b>
            <small aria-hidden>→</small>
            <b data-testid="risk-after">{cmp.risk.after}</b>
          </span>
          <span className="stat-sub">
            {cmp.risk.beforeLabel} → {cmp.risk.afterLabel} · {cmp.risk.after === cmp.risk.before ? 'no net change' : `${cmp.risk.after > cmp.risk.before ? '+' : '−'}${Math.abs(cmp.risk.after - cmp.risk.before)} points`}
          </span>
        </div>
        {(['worse', 'better', 'neutral'] as Verdict[]).map((v) => (
          <button key={v} className={`stat ${TONE[v]}`} data-testid={`cmp-count-${v}`} aria-pressed={filter === v} onClick={() => (setTab('changes'), setFilter((cur) => (cur === v ? 'all' : v)))} title={`Filter the changes: ${verdictLabel(v, cmp.you)}`}>
            <span className="stat-label">
              <i aria-hidden /> {verdictLabel(v, cmp.you)}
            </span>
            <span className="stat-num">
              <b>{cmp.counts[v]}</b>
            </span>
            <span className="stat-sub">{v === 'worse' ? 'push back before signing' : v === 'better' ? 'concessions to keep' : 'no rule-detected risk change'}</span>
          </button>
        ))}
      </div>

      <div className="tile trust-tile cmp-how" data-testid="compare-trust">
        <h3>How this was worked out</h3>
        <ul>
          <li>
            Clauses aligned by number and heading, then by wording: <b>{cmp.unchanged}</b> unchanged, <b>{cmp.changes.length}</b> changed
            {cmp.renumbered.length > 0 && (
              <>
                , <b>{cmp.renumbered.length}</b> renumbered ({cmp.renumbered.map((r) => `§${r.from} → §${r.to}`).join(', ')})
              </>
            )}
          </li>
          <li>Verdicts and risk deltas come from the deterministic rules run on both versions. A change the rules do not recognise is marked neutral, so read it yourself.</li>
          {!ai && <li>No AI call was made — nothing left this device.</li>}
          {ai && !ai.meta.error && (
            <>
              <li className={ai.meta.rejected.length ? 'warn' : ''} data-testid="compare-ai-meta">
                AI explanations: <b>{ai.meta.kept}</b> kept / <b>{ai.meta.rejected.length}</b> discarded after the quote and number checks. AI cannot change a verdict.
              </li>
              <li>
                Only the changed clauses were sent, with <b>{ai.meta.redactions}</b> identifiers replaced first{ai.meta.partiesMasked ? ` (including ${ai.meta.partiesMasked} party name${ai.meta.partiesMasked === 1 ? '' : 's'})` : ''}
              </li>
            </>
          )}
          {ai?.meta.error && (
            <li className="warn" data-testid="compare-ai-error">
              AI explanations unavailable: {ai.meta.error} The rule-based comparison is unaffected.
            </li>
          )}
        </ul>
        {ai && ai.meta.rejected.length > 0 && (
          <details>
            <summary>Show discarded AI explanations</summary>
            {ai.meta.rejected.map((r, i) => (
              <p key={i} className="rejected">
                <b>§{r.clause}</b> — discarded because {REASON[r.reason]}
                {r.detail ? ` (${r.detail})` : ''}.
              </p>
            ))}
          </details>
        )}
        {cmp.preamble && (
          <details data-testid="compare-preamble">
            <summary>The preamble (title, parties, dates) also differs — check it by eye</summary>
            <p className="redline-text">
              <Ops ops={cmp.preamble} />
            </p>
          </details>
        )}
      </div>

      <div className="cmp-bar">
        <div className="tabs" role="tablist" aria-label="Comparison sections">
          {(['changes', 'email'] as Tab[]).map((t) => (
            <button key={t} id={`cmp-tab-${t}`} role="tab" aria-selected={tab === t} aria-controls={tab === t ? 'cmp-panel' : undefined} className={tab === t ? 'on' : ''} onClick={() => setTab(t)} data-testid={`cmp-tab-${t}`}>
              {t === 'changes' ? `Changes (${cmp.changes.length})` : 'E-mail draft'}
            </button>
          ))}
        </div>
        {aiAvailable && (
          <button className="btn" onClick={explain} disabled={explaining || !cmp.changes.length || Boolean(ai && !ai.meta.error)} data-testid="compare-explain" title="Sends only the changed clauses, after identifiers and party names are replaced with placeholders">
            {explaining ? 'Asking Claude…' : ai && !ai.meta.error ? 'Explained by Claude ✓' : 'Explain changes with Claude'}
          </button>
        )}
        <button className="btn primary dl-docx" onClick={downloadDocx} disabled={!cmp.changes.length} data-testid="compare-docx" aria-label="Download the change list as .docx with tracked changes" title="Word file: their edits as tracked changes, the verdict under each clause">
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
            <path d="M8 2v8m0 0L4.5 6.5M8 10l3.5-3.5M2.5 13.5h11" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          .docx <span>(tracked changes)</span>
        </button>
      </div>

      {tab === 'changes' && (
        <div className="cmp-list" role="tabpanel" id="cmp-panel" aria-labelledby="cmp-tab-changes">
          {filter !== 'all' && (
            <p className="muted cmp-filter-note">
              Showing {shown.length} of {cmp.changes.length} changes ({verdictLabel(filter, cmp.you).toLowerCase()}).{' '}
              <button className="link" onClick={() => setFilter('all')}>
                Show all
              </button>
            </p>
          )}
          {shown.map((c) => (
            <ChangeCard key={c.id} c={c} label={verdictLabel(c.verdict, cmp.you)} />
          ))}
          {!cmp.changes.length && <p className="muted">The two versions have the same clause text.</p>}
          {cmp.changes.length > 0 && !shown.length && <p className="muted">No changes with this verdict.</p>}
        </div>
      )}

      {tab === 'email' && (
        <div className="cmp-list" role="tabpanel" id="cmp-panel" aria-labelledby="cmp-tab-email">
          <div className="panel-actions">
            <p className="muted">Reply to their revision: accepts what improved, pushes back on what got worse. Edit freely — a starting point, not legal advice.</p>
            <button className="btn primary" onClick={copy}>
              {copied ? 'Copied ✓' : 'Copy e-mail'}
            </button>
          </div>
          <textarea className="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Reply e-mail draft with the change list" data-testid="compare-email" />
        </div>
      )}
    </section>
  );
}

function Ops({ ops }: { ops: Op[] }) {
  return <>{ops.map((o, i) => (o.kind === 'eq' ? <span key={i}>{o.text}</span> : o.kind === 'del' ? <del key={i}>{o.text}</del> : <ins key={i}>{o.text}</ins>))}</>;
}

function ChangeCard({ c, label }: { c: Change; label: string }) {
  const { left, right } = sideBySide(c.ops);
  const clause = (c.after ?? c.before)!;
  return (
    <article className={`cmp-card ${TONE[c.verdict]}`} data-testid="change" data-verdict={c.verdict} data-clause={clause.id} aria-label={`Clause ${changeRef(c)}: ${label}`}>
      <header className="cmp-card-head">
        <span className="clause-ref mono">§{clause.id}</span>
        <h3>{clause.heading}</h3>
        <span className={`sev ${TONE[c.verdict]}`} data-testid="verdict">
          {label}
        </span>
        {c.mixed && <span className="cmp-chip">mixed: net verdict</span>}
        {c.kind === 'added' && <span className="cmp-chip">new clause</span>}
        {c.kind === 'removed' && <span className="cmp-chip">deleted clause</span>}
        {c.renumberedFrom && (
          <span className="cmp-chip" data-testid="renumbered">
            was §{c.renumberedFrom} · matched by wording
          </span>
        )}
      </header>
      <div className="cmp-cols">
        <div className="cmp-col" data-testid="col-before">
          <span className="cmp-col-label">Original{c.before ? ` · §${c.before.id}` : ''}</span>
          {left.length ? (
            <p className="redline-text">
              <Ops ops={left} />
            </p>
          ) : (
            <p className="muted cmp-empty">Not in the original.</p>
          )}
        </div>
        <div className="cmp-col" data-testid="col-after">
          <span className="cmp-col-label">Revised draft{c.after ? ` · §${c.after.id}` : ''}</span>
          {right.length ? (
            <p className="redline-text">
              <Ops ops={right} />
            </p>
          ) : (
            <p className="muted cmp-empty">Deleted in the revised draft.</p>
          )}
        </div>
      </div>
      <ul className="cmp-deltas">
        {c.deltas.map((d, i) => (
          <li key={i} className={d.effect} data-testid="delta">
            {d.text}
          </li>
        ))}
        {!c.deltas.length && <li className="neutral">No rule-detected risk change. Read the new wording yourself.</li>}
      </ul>
      {c.ai && (
        <p className="cmp-ai" data-testid="ai-explanation">
          <span className="src ai">AI</span> {c.ai.explanation} <span className="verified">✓ quote and numbers checked</span>
        </p>
      )}
    </article>
  );
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
