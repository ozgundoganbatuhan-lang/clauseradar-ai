import { useMemo, useState } from 'react';
import { DISCLAIMER, prettyModel, type Doc } from '../App';
import { contractValue, fmt, fxImpact } from '../engine/fx';
import { buildRedline, redlineDocx, redlineHtml } from '../engine/redline';
import { score } from '../engine/score';
import type { Analysis, Clause, Finding, Severity } from '../engine/types';

const SEV_LABEL: Record<Severity, string> = { red: 'High risk', amber: 'Negotiate', green: 'OK' };
type Tab = 'findings' | 'redline' | 'email';
type Filter = 'all' | Severity;

interface Props {
  doc: Doc;
  analysis: Analysis;
  onRestart: () => void;
  onRerun: () => void;
}

export function Results({ doc, analysis, onRestart, onRerun }: Props) {
  const [tab, setTab] = useState<Tab>('findings');
  const [filter, setFilter] = useState<Filter>('all');
  const [active, setActive] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<Set<string>>(() => new Set(analysis.findings.filter((f) => f.suggestion && f.severity !== 'green').map((f) => f.id)));
  const [email, setEmail] = useState(analysis.negotiationEmail);
  const [copied, setCopied] = useState<string | null>(null);
  const [more, setMore] = useState(false);

  const s = useMemo(() => score(analysis.findings), [analysis.findings]);
  const redline = useMemo(() => buildRedline(analysis.clauses, analysis.findings, accepted), [analysis, accepted]);
  const shown = analysis.findings.filter((f) => filter === 'all' || f.severity === filter);
  const value = useMemo(() => contractValue(analysis.clauses.map((c) => c.text).join('\n')), [analysis.clauses]);
  const hasFx = analysis.findings.some((f) => f.category === 'FX & Currency');

  const focus = (f: Finding) => {
    setActive(f.id);
    document.getElementById(`clause-${f.clauseId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  const focusCard = (id: string) => {
    setActive(id);
    setTab('findings');
    setFilter('all');
    requestAnimationFrame(() => document.getElementById(`card-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
  };

  const copy = async (what: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      setCopied('error');
    }
  };

  const download = () => {
    const html = redlineHtml(`ClauseRadar redline — ${doc.name}`, redline, DISCLAIMER);
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `clauseradar-redline-${slug(doc.name)}.html` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const downloadDocx = async () => {
    const blob = await redlineDocx(`ClauseRadar redline — ${doc.name}`, redline, DISCLAIMER);
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: `clauseradar-redline-${slug(doc.name)}.docx` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const m = analysis.meta;

  return (
    <section className="results">
      <div className="results-head">
        <div>
          <p className="eyebrow">
            {doc.sample && <span className="sample-tag">Fictional sample</span>} Scan report
          </p>
          <h1 className="doc-title">{doc.name}</h1>
          <p className="muted">
            Reviewed {analysis.you ? <>as the <b>{analysis.you.name}</b></> : 'neutrally'} · {analysis.clauses.filter((c) => c.id !== '0').length} clauses · {m.mode === 'ai' ? prettyModel(m.model) + ' + rule engine' : 'offline rule engine'}
          </p>
        </div>
        <div className="head-actions">
          <button className="btn ghost" onClick={onRerun}>
            Change party / AI
          </button>
          <button className="btn ghost" onClick={onRestart}>
            New contract
          </button>
        </div>
      </div>

      {m.languageWarning && (
        <p className="lang-warning" role="alert" data-testid="language-warning">
          <strong>Language not supported.</strong> {m.languageWarning}
        </p>
      )}

      <div className="dash">
        <div className="tile gauge-tile">
          <Gauge value={s.index} label={s.label} />
          <div className="counts">
            <span className="count red" data-testid="count-red">
              <b>{s.red}</b> high
            </span>
            <span className="count amber" data-testid="count-amber">
              <b>{s.amber}</b> negotiate
            </span>
            <span className="count green">
              <b>{s.green}</b> ok
            </span>
          </div>
        </div>

        <div className="tile summary-tile">
          <h3>Verdict</h3>
          <p data-testid="summary" className={`verdict ${more ? 'open' : ''}`}>
            {analysis.summary}
          </p>
          {analysis.summary.length > 260 && (
            <button className="link small" onClick={() => setMore((v) => !v)}>
              {more ? 'Show less' : 'Read full verdict'}
            </button>
          )}
          <div className="heat" aria-label="Risk by category">
            {s.byCategory
              .filter((c) => c.worst !== 'none')
              .map((c) => (
                <span key={c.category} className={`heat-cell ${c.worst}`} title={`${c.category}: ${c.count}`}>
                  {c.category}
                </span>
              ))}
          </div>
        </div>

        <div className="tile trust-tile" data-testid="trust">
          <h3>Trust panel</h3>
          {m.mode === 'ai' ? (
            <ul>
              <li>
                <b>{m.aiVerified}</b> of {m.aiProposed} AI claims verified against the contract text
              </li>
              <li className={m.aiRejected.length ? 'warn' : ''}>
                <b>{m.aiRejected.length}</b> discarded — quote not found in the document
              </li>
              <li className={m.explanationsReverted.length ? 'warn' : ''} data-testid="explanations">
                AI explanations of rule findings: <b>{m.explanationsKept}</b> kept / <b>{m.explanationsReverted.length}</b> reverted to the rule text
              </li>
              <li>
                <b>{m.redactions}</b> identifiers replaced before the AI call{m.partiesMasked ? ` (including ${m.partiesMasked} party name${m.partiesMasked === 1 ? '' : 's'})` : ''}
              </li>
              <li>Numeric thresholds come from rules; AI cannot downgrade a rule's severity</li>
            </ul>
          ) : (
            <ul>
              <li>
                <b>Offline mode.</b> {m.offlineReason ?? 'Rule engine only.'}
              </li>
              <li>All flags come from deterministic, auditable rules — no data left this device.</li>
            </ul>
          )}
          {m.guardDemo && (
            <div className="guard-demo" data-testid="guard-demo">
              <p>
                <span className="demo-tag">Demo of the quote check</span> The demo injected one made-up claim — it did not come from AI — and ran it through the same check every AI finding goes through.
              </p>
              <p className="rejected">
                <b>{m.guardDemo.rejected ? 'Rejected' : 'Accepted'}:</b> “{m.guardDemo.quote}” — {m.guardDemo.reason}.
              </p>
              <p className="hint">The check proves a quote exists in the contract. It does not prove the explanation is right.</p>
            </div>
          )}
          {m.aiRejected.length > 0 && (
            <details>
              <summary>Show discarded AI claims</summary>
              {m.aiRejected.map((r, i) => (
                <p key={i} className="rejected">
                  <b>{r.title}</b> — “{r.quote}” <span className="muted">({r.reason === 'too-short' ? 'quote too short to be specific' : 'not found in the contract'})</span>
                </p>
              ))}
            </details>
          )}
          {m.explanationsReverted.length > 0 && (
            <details>
              <summary>Show reverted AI explanations</summary>
              {m.explanationsReverted.map((r, i) => (
                <p key={i} className="rejected">
                  <b>§{r.clauseId} {r.title}</b> — the AI text mentioned {r.numbers.join(', ')}, which {r.numbers.length === 1 ? 'is' : 'are'} not in the contract. The rule explanation is shown instead.
                </p>
              ))}
            </details>
          )}
        </div>

        {value && hasFx && <FxTile money={value} />}
      </div>

      <div className="workspace">
        <article className="docpane" aria-label="Contract text">
          <div className="pane-head">
            <h2>Contract</h2>
            <span className="legend">
              <i className="red" /> high <i className="amber" /> negotiate <i className="green" /> ok
            </span>
          </div>
          <div className="doc-scroll">
            {groupByHeading(analysis.clauses).map(([heading, cs]) => (
              <div key={heading + cs[0].id} className="doc-section">
                {heading !== 'Preamble' && <h4>{heading}</h4>}
                {cs.map((c) => (
                  <ClauseBlock key={c.id} clause={c} findings={analysis.findings.filter((f) => f.clauseId === c.id)} active={active} onPick={focusCard} />
                ))}
              </div>
            ))}
          </div>
        </article>

        <aside className="sidepane">
          <div className="tabs" role="tablist">
            {(['findings', 'redline', 'email'] as Tab[]).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)} data-testid={`tab-${t}`}>
                {t === 'findings' ? `Findings (${analysis.findings.length})` : t === 'redline' ? `Redline (${redline.length})` : 'E-mail draft'}
              </button>
            ))}
          </div>

          {tab === 'findings' && (
            <div className="tabpanel">
              <div className="filters">
                {(['all', 'red', 'amber', 'green'] as Filter[]).map((f) => (
                  <button key={f} className={`filter ${f} ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>
                    {f === 'all' ? 'All' : SEV_LABEL[f]}
                  </button>
                ))}
              </div>
              <div className="cards">
                {shown.map((f) => (
                  <FindingCard
                    key={f.id}
                    f={f}
                    active={active === f.id}
                    onFocus={() => focus(f)}
                    included={accepted.has(f.id)}
                    onToggle={() =>
                      setAccepted((prev) => {
                        const n = new Set(prev);
                        if (n.has(f.id)) n.delete(f.id);
                        else n.add(f.id);
                        return n;
                      })
                    }
                  />
                ))}
                {!shown.length && <p className="muted">Nothing in this category.</p>}
              </div>
            </div>
          )}

          {tab === 'redline' && (
            <div className="tabpanel">
              <div className="panel-actions">
                <p className="muted">Counter-proposals applied to {redline.length} clauses. Untick a finding to drop it from the redline.</p>
                <div className="dl-buttons">
                  <button className="btn primary" onClick={downloadDocx} disabled={!redline.length} data-testid="download-redline-docx">
                    Download .docx (tracked changes)
                  </button>
                  <button className="btn ghost" onClick={download} disabled={!redline.length} data-testid="download-redline">
                    Download .html
                  </button>
                </div>
              </div>
              {redline.map((r) => (
                <div key={r.clause.id} className="redline-item">
                  <h4>
                    <span className="mono">§{r.clause.id}</span> {r.clause.heading}
                  </h4>
                  <p className="redline-text">
                    {r.ops.map((o, i) => (o.kind === 'eq' ? <span key={i}>{o.text}</span> : o.kind === 'del' ? <del key={i}>{o.text}</del> : <ins key={i}>{o.text}</ins>))}
                  </p>
                </div>
              ))}
              {!redline.length && <p className="muted">No counter-proposals selected.</p>}
            </div>
          )}

          {tab === 'email' && (
            <div className="tabpanel">
              <div className="panel-actions">
                <p className="muted">Edit freely — this is a starting point, not legal advice.</p>
                <button className="btn primary" onClick={() => copy('email', email)}>
                  {copied === 'email' ? 'Copied ✓' : 'Copy e-mail'}
                </button>
              </div>
              <textarea className="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Negotiation e-mail draft" data-testid="email" />
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}

function FindingCard({ f, active, onFocus, included, onToggle }: { f: Finding; active: boolean; onFocus: () => void; included: boolean; onToggle: () => void }) {
  return (
    <div id={`card-${f.id}`} className={`card ${f.severity} ${active ? 'active' : ''}`} data-testid="finding">
      <div className="card-top">
        <span className={`sev ${f.severity}`}>{SEV_LABEL[f.severity]}</span>
        <span className="cat">{f.category}</span>
        <button className="clause-ref mono" onClick={onFocus} aria-label={`Show clause ${f.clauseId} in the contract`}>
          §{f.clauseId}
        </button>
      </div>
      <h3>{f.title}</h3>
      <blockquote onClick={onFocus} tabIndex={0} role="button" aria-label={`Quote from clause ${f.clauseId}; press Enter to show it in the contract`} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onFocus())}>
        “{f.quote}”
      </blockquote>
      <p className="why">{f.explanation}</p>
      {f.suggestion && (
        <details className="counter">
          <summary>Counter-proposal</summary>
          <p>{f.suggestion}</p>
          <label className="inc">
            <input type="checkbox" checked={included} onChange={onToggle} /> Include in redline
          </label>
        </details>
      )}
      <div className="card-foot">
        <span className={`src ${f.source.replace('+', '-')}`}>{f.source === 'rule' ? 'Rule' : f.source === 'ai' ? 'AI' : 'Rule + AI'}</span>
        <span className="verified" title="The quote was found verbatim in the contract">
          ✓ verbatim quote
        </span>
        {f.favours === 'you' && <span className="fav">favours you</span>}
        {f.source === 'ai' && <span className="conf">confidence {Math.round(f.confidence * 100)}%</span>}
      </div>
    </div>
  );
}

function ClauseBlock({ clause, findings, active, onPick }: { clause: Clause; findings: Finding[]; active: string | null; onPick: (id: string) => void }) {
  const worst = findings.some((f) => f.severity === 'red') ? 'red' : findings.some((f) => f.severity === 'amber') ? 'amber' : findings.length ? 'green' : '';
  const segments = highlight(clause.text, findings);
  return (
    <div id={`clause-${clause.id}`} className={`clause ${worst} ${findings.some((f) => f.id === active) ? 'active' : ''}`}>
      {clause.id !== '0' && <span className="clause-id mono">{clause.id}</span>}
      <p>
        {segments.map((seg, i) =>
          seg.f ? (
            <mark key={i} className={seg.f.severity} onClick={() => onPick(seg.f!.id)} title={seg.f.title} tabIndex={0} role="button" aria-label={`${seg.f.title}: show finding`} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPick(seg.f!.id))}>
              {seg.text}
            </mark>
          ) : (
            <span key={i}>{seg.text}</span>
          ),
        )}
      </p>
    </div>
  );
}

function highlight(text: string, findings: Finding[]) {
  const ranges = findings
    .map((f) => ({ f, start: text.indexOf(f.quote), end: 0 }))
    .filter((r) => r.start >= 0)
    .map((r) => ({ ...r, end: r.start + r.f.quote.length }))
    .sort((a, b) => a.start - b.start || rank(b.f) - rank(a.f));
  const out: { text: string; f?: Finding }[] = [];
  let pos = 0;
  for (const r of ranges) {
    if (r.start < pos) continue;
    if (r.start > pos) out.push({ text: text.slice(pos, r.start) });
    out.push({ text: text.slice(r.start, r.end), f: r.f });
    pos = r.end;
  }
  if (pos < text.length) out.push({ text: text.slice(pos) });
  return out;
}
const rank = (f: Finding) => ({ red: 2, amber: 1, green: 0 })[f.severity];

function groupByHeading(clauses: Clause[]): [string, Clause[]][] {
  const out: [string, Clause[]][] = [];
  for (const c of clauses) {
    const last = out[out.length - 1];
    if (last && last[0] === c.heading) last[1].push(c);
    else out.push([c.heading, [c]]);
  }
  return out;
}

function Gauge({ value, label }: { value: number; label: string }) {
  const r = 52;
  const c = Math.PI * r;
  const color = value >= 75 ? 'var(--red)' : value >= 50 ? 'var(--red-soft)' : value >= 25 ? 'var(--amber)' : 'var(--green)';
  return (
    <div className="gauge" role="img" aria-label={`Risk index ${value} of 100, ${label}`}>
      <svg viewBox="0 0 130 74" width="170">
        <path d="M13 66 A52 52 0 0 1 117 66" fill="none" stroke="var(--line)" strokeWidth="10" strokeLinecap="round" />
        <path d="M13 66 A52 52 0 0 1 117 66" fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(c * value) / 100} ${c}`} className="gauge-arc" />
      </svg>
      <div className="gauge-num">
        <b data-testid="risk-index">{value}</b>
        <span>{label} risk</span>
      </div>
    </div>
  );
}

function FxTile({ money }: { money: { currency: string; amount: number } }) {
  const [move, setMove] = useState(15);
  const hit = fxImpact(money.amount, move);
  return (
    <div className="tile fx-tile" data-testid="fx">
      <h3>FX stress test</h3>
      <p className="muted">
        Contract value detected: <b className="mono">{fmt(money)}</b>
      </p>
      <label className="fx-label" htmlFor="fx-move">
        Adverse currency move: <b className="mono">{move}%</b>
      </label>
      <input id="fx-move" type="range" min={0} max={40} step={1} value={move} onChange={(e) => setMove(Number(e.target.value))} />
      <p className="fx-hit">
        <span className="mono">−{fmt({ currency: money.currency, amount: hit })}</span>
        <small>margin at risk per year</small>
      </p>
      <p className="hint">Illustrative only: who absorbs this depends on the FX clause flagged below.</p>
    </div>
  );
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
