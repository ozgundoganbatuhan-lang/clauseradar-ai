import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { DISCLAIMER, prettyModel, type Doc } from '../App';
import { contractValue, fmt, fxImpact } from '../engine/fx';
import { buildRedline, redlineDocx, redlineHtml } from '../engine/redline';
import { score } from '../engine/score';
import { PRECEDENT_SOURCE, precedentFor } from '../engine/precedent';
import type { Analysis, Clause, Finding, Severity } from '../engine/types';
import { extractDeadlines } from '../engine/deadlines';
import { Deadlines } from './Deadlines';
import { WhatIf } from './WhatIf';
import { Share } from './Share';
import { Checklist } from './Checklist';
import { plainFor, readingGrade } from '../engine/plain';
import { Coverage } from './Coverage';
import { Law, LawCtx, LawScope } from './Law';
import { lawContext } from '../engine/law';

const SEV_LABEL: Record<Severity, string> = { red: 'High risk', amber: 'Negotiate', green: 'OK' };
type Tab = 'findings' | 'redline' | 'dates' | 'coverage' | 'email';
const TABS: Tab[] = ['findings', 'redline', 'dates', 'coverage', 'email'];
const STAT_SUB: Record<Severity, string> = { red: 'address before signing', amber: 'worth pushing back on', green: 'acceptable or in your favour' };
/** Click-sync selection: a clause, and optionally one specific finding inside it. */
type Selection = { clause: string; finding: string | null } | null;
type Filter = 'all' | Severity;

interface Props {
  doc: Doc;
  analysis: Analysis;
  onRestart: () => void;
  onRerun: () => void;
  /** Offered on the instant demo: replay the real recorded Claude run for this sample (no API call). */
  onRecorded?: () => void;
}

export function Results({ doc, analysis, onRestart, onRerun, onRecorded }: Props) {
  const [tab, setTab] = useState<Tab>('findings');
  const [filter, setFilter] = useState<Filter>('all');
  const [sel, setSel] = useState<Selection>(null);
  const docScroll = useRef<HTMLDivElement>(null);
  const [accepted, setAccepted] = useState<Set<string>>(() => new Set(analysis.findings.filter((f) => f.suggestion && f.severity !== 'green').map((f) => f.id)));
  const [email, setEmail] = useState(analysis.negotiationEmail);
  const [copied, setCopied] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [plain, setPlain] = useState(false);
  const grades = useMemo(() => {
    const withPlain = analysis.findings.filter((f) => plainFor(f));
    return { before: readingGrade(withPlain.map((f) => f.explanation).join(' ')), after: readingGrade(withPlain.map((f) => plainFor(f)!).join(' ')), n: withPlain.length };
  }, [analysis.findings]);
  const lawCtx = useMemo(() => lawContext(analysis.clauses), [analysis.clauses]);
  const dateCount = useMemo(() => extractDeadlines(analysis.clauses, '2000-01-01').length, [analysis.clauses]);

  const s = useMemo(() => score(analysis.findings), [analysis.findings]);
  const redline = useMemo(() => buildRedline(analysis.clauses, analysis.findings, accepted), [analysis, accepted]);
  const shown = analysis.findings.filter((f) => filter === 'all' || f.severity === filter);
  const value = useMemo(() => contractValue(analysis.clauses.map((c) => c.text).join('\n')), [analysis.clauses]);
  const hasFx = analysis.findings.some((f) => f.category === 'FX & Currency');

  const behavior = (): ScrollBehavior => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

  /** Brings a clause into view inside the contract panel without dragging the page along when the panel is already on screen. */
  const showClause = (clauseId: string) => {
    const el = document.getElementById(`clause-${clauseId}`);
    const box = docScroll.current;
    if (!el || !box) return;
    const e = el.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    const visTop = Math.max(b.top, 0);
    const visBottom = Math.min(b.bottom, window.innerHeight);
    const desiredTop = visTop + Math.max(8, (visBottom - visTop - e.height) / 2);
    const target = Math.min(Math.max(box.scrollTop + e.top - desiredTop, 0), box.scrollHeight - box.clientHeight);
    const landsAt = e.top - (target - box.scrollTop);
    if (landsAt >= visTop && landsAt + Math.min(e.height, 80) <= visBottom) box.scrollTo({ top: target, behavior: behavior() });
    else el.scrollIntoView({ behavior: behavior(), block: 'center' });
  };
  /** Finding → clause. */
  const focus = (f: Finding) => {
    setSel({ clause: f.clauseId, finding: f.id });
    showClause(f.clauseId);
  };
  /** Clause (or one highlighted quote in it) → its finding cards. */
  const focusCards = (clauseId: string, findingId: string | null) => {
    setSel({ clause: clauseId, finding: findingId });
    setTab('findings');
    setFilter('all');
    const first = findingId ?? analysis.findings.find((f) => f.clauseId === clauseId)?.id;
    requestAnimationFrame(() => {
      const card = first && document.getElementById(`card-${first}`);
      if (!card) return;
      const r = card.getBoundingClientRect();
      if (r.top < 150 || r.bottom > window.innerHeight) card.scrollIntoView({ behavior: behavior(), block: 'start' });
    });
  };
  const isActive = (f: Finding) => sel !== null && sel.clause === f.clauseId && (sel.finding === null || sel.finding === f.id);

  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = TABS.indexOf(tab);
    const next = e.key === 'ArrowRight' ? TABS[(i + 1) % TABS.length] : e.key === 'ArrowLeft' ? TABS[(i + TABS.length - 1) % TABS.length] : e.key === 'Home' ? TABS[0] : e.key === 'End' ? TABS[TABS.length - 1] : null;
    if (!next) return;
    e.preventDefault();
    setTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  };
  const pickSeverity = (sev: Severity) => {
    setTab('findings');
    setFilter((cur) => (cur === sev ? 'all' : sev));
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
  const [checklist, setChecklist] = useState(false);
  const [preview, setPreview] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  // Step 1: show the checklist on screen. The print copy is mounted on first use only, so its (hidden) text never
  // duplicates the report on screen.
  const openChecklist = () => {
    flushSync(() => {
      setChecklist(true);
      setPreview(true);
    });
    const d = dialogRef.current;
    if (d && !d.open) (typeof d.showModal === 'function' ? d.showModal() : d.setAttribute('open', ''));
  };
  const closeChecklist = () => {
    dialogRef.current?.close();
    setPreview(false);
  };
  // Step 2: print or save as PDF from the preview.
  const printChecklist = () => {
    flushSync(() => setChecklist(true));
    document.body.classList.add('printing-checklist');
    const done = () => {
      document.body.classList.remove('printing-checklist');
      window.removeEventListener('afterprint', done);
    };
    window.addEventListener('afterprint', done);
    window.print();
  };

  return (
    <LawCtx.Provider value={lawCtx}>
    <section className="results">
      {checklist && <Checklist analysis={analysis} docName={doc.name} disclaimer={DISCLAIMER} />}
      <dialog ref={dialogRef} className="cl-dialog" aria-labelledby="cl-title" data-testid="checklist-dialog" onClose={() => setPreview(false)}>
        {preview && (
          <>
            <div className="cl-dialog-bar">
              <button className="btn primary" onClick={printChecklist} data-testid="checklist-print-now">
                Print / Save as PDF
              </button>
              <button className="btn ghost" onClick={closeChecklist} data-testid="checklist-close">
                Close
              </button>
            </div>
            <Checklist analysis={analysis} docName={doc.name} disclaimer={DISCLAIMER} preview />
          </>
        )}
      </dialog>
      <div className="results-head">
        <div>
          <p className="eyebrow">
            {doc.sample && <span className="sample-tag">Fictional sample</span>}
            {doc.template && <span className="sample-tag real-tag" data-testid="template-badge">Open-licence template · {doc.template}</span>}
            {doc.shared && <span className="sample-tag shared-tag" data-testid="shared-badge">Opened from a shared link</span>}
            {doc.real && <span className="sample-tag real-tag">Real contract · CUAD v1, CC BY 4.0</span>}
            {m.recorded && (
              <span className="sample-tag rec-tag" data-testid="recorded-badge">
                Recorded AI run · {m.recorded.label}
              </span>
            )}{' '}
            Scan report
          </p>
          <h1 className="doc-title">{doc.name}</h1>
          <p className="muted">
            Reviewed {analysis.you ? <>as the <b>{analysis.you.name}</b></> : 'neutrally'} · {analysis.clauses.filter((c) => c.id !== '0').length} clauses · {m.mode === 'ai' ? prettyModel(m.model) + ' + rule engine' : 'offline rule engine'}
          </p>
        </div>
        <div className="head-actions">
          <Share doc={doc} analysis={analysis} />
          <button className="btn ghost" onClick={openChecklist} data-testid="print-checklist" title="Preview, then print or save as PDF: what to fix, what to push back on, and the dates to diarise">
            Before-you-sign checklist
          </button>
          <button className="btn ghost" onClick={onRerun}>
            Change party / AI
          </button>
          <button className="btn ghost" onClick={onRestart}>
            New contract
          </button>
        </div>
      </div>

      {doc.shared && (
        <p className="shared-note" data-testid="shared-note">
          <b>Shared report.</b> It was rebuilt from the link itself; nothing was fetched from a server. {analysis.findings.filter((f) => f.verified).length} of {analysis.findings.length} quotes were found verbatim in the contract text carried by the link
          {analysis.findings.some((f) => !f.verified) ? '; the others are marked unverified.' : '.'}
        </p>
      )}

      {m.languageWarning && (
        <p className="lang-warning" role="alert" data-testid="language-warning">
          <strong>Language not supported.</strong> {m.languageWarning}
        </p>
      )}

      <div className="stats" data-testid="stats">
        <div className="stat risk">
          <span className="stat-label">Risk index</span>
          <span className="stat-num">
            <b data-testid="risk-index">{s.index}</b>
            <small>/100</small>
          </span>
          <span className="stat-sub">{s.label} risk</span>
          <span className="meter" role="img" aria-label={`Risk index ${s.index} of 100, ${s.label}`}>
            <i style={{ width: `${s.index}%`, background: s.index >= 75 ? 'var(--red)' : s.index >= 50 ? 'var(--red-soft)' : s.index >= 25 ? 'var(--amber)' : 'var(--green)' }} />
          </span>
        </div>
        {(['red', 'amber', 'green'] as Severity[]).map((sev) => (
          <button key={sev} className={`stat ${sev}`} data-testid={`count-${sev}`} aria-pressed={filter === sev} onClick={() => pickSeverity(sev)} title={`Filter the findings: ${SEV_LABEL[sev]}`}>
            <span className="stat-label">
              <i aria-hidden /> {SEV_LABEL[sev]}
            </span>
            <span className="stat-num">
              <b>{s[sev]}</b>
            </span>
            <span className="stat-sub">{STAT_SUB[sev]}</span>
          </button>
        ))}
      </div>

      <div className="dash">
        <div className="tile summary-tile">
          <h3>Verdict</h3>
          <p data-testid="summary" className={`verdict ${more || analysis.summary.length <= 260 ? 'open' : ''}`}>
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
          {m.recorded && (
            <p className="recorded-note" data-testid="recorded-note">
              <b>Recorded run.</b> This is a real {prettyModel(m.model)} response recorded on {m.recorded.label} (docs/eval/ai-responses.json). It was replayed just now through the same redaction, quote and number checks as a live call. No API call was made.
            </p>
          )}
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
                {m.guardDemo && onRecorded && (
                  <>
                    {' '}
                    <button className="link inline-cta" onClick={onRecorded} data-testid="trust-recorded">
                      See Claude's recorded review of this contract →
                    </button>
                  </>
                )}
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
        <article className="docpane" aria-label="Contract text" data-testid="contract-panel">
          <div className="pane-head">
            <h2>Contract</h2>
            <span className="legend">
              <i className="red" /> high <i className="amber" /> negotiate <i className="green" /> ok
            </span>
          </div>
          <div className="doc-scroll" ref={docScroll} data-testid="contract-scroll">
            {groupByHeading(analysis.clauses).map(([heading, cs]) => (
              <div key={heading + cs[0].id} className="doc-section">
                {heading !== 'Preamble' && <h4>{heading}</h4>}
                {cs.map((c) => (
                  <ClauseBlock key={c.id} clause={c} findings={analysis.findings.filter((f) => f.clauseId === c.id)} sel={sel} onPick={focusCards} />
                ))}
              </div>
            ))}
          </div>
        </article>

        <aside className="sidepane">
          <div className="side-head" data-testid="side-head">
            <div className="tabs" role="tablist" aria-label="Report sections" onKeyDown={onTabKey}>
              {TABS.map((t) => (
                <button key={t} id={`tab-${t}`} role="tab" aria-selected={tab === t} aria-controls={tab === t ? 'report-panel' : undefined} tabIndex={tab === t ? 0 : -1} className={tab === t ? 'on' : ''} onClick={() => setTab(t)} data-testid={`tab-${t}`}>
                  {t === 'findings' ? `Findings (${analysis.findings.length})` : t === 'redline' ? `Redline (${redline.length})` : t === 'dates' ? `Deadlines (${dateCount})` : t === 'coverage' ? 'Coverage' : 'E-mail'}
                </button>
              ))}
            </div>
            <button className="btn primary dl-docx" onClick={downloadDocx} disabled={!redline.length} data-testid="download-redline-docx" aria-label="Download .docx (tracked changes) redline" title="Download the redline as a Word file with tracked changes">
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
                <path d="M8 2v8m0 0L4.5 6.5M8 10l3.5-3.5M2.5 13.5h11" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              .docx <span>(tracked changes)</span>
            </button>
          </div>

          {tab === 'findings' && (
            <div className="tabpanel" role="tabpanel" id="report-panel" aria-labelledby="tab-findings">
              <div className="plain-bar">
                <button className={`plain-toggle ${plain ? 'on' : ''}`} aria-pressed={plain} onClick={() => setPlain((v) => !v)} data-testid="plain-toggle">
                  <i aria-hidden /> Plain English
                </button>
                {plain && (
                  <span className="hint" data-testid="plain-grade">
                    Reading level ≈ grade {Math.round(grades.before)} → {Math.round(grades.after)} (Flesch-Kincaid) · hand-written per rule, no AI
                  </span>
                )}
              </div>
              <LawScope />
              <div className="filters" role="group" aria-label="Filter findings by severity">
                {(['all', 'red', 'amber', 'green'] as Filter[]).map((f) => (
                  <button key={f} className={`filter ${f} ${filter === f ? 'on' : ''}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>
                    {f === 'all' ? 'All' : SEV_LABEL[f]}
                  </button>
                ))}
              </div>
              <div className="cards">
                {shown.map((f) => (
                  <FindingCard
                    key={f.id}
                    f={f}
                    active={isActive(f)}
                    onFocus={() => focus(f)}
                    included={accepted.has(f.id)}
                    plain={plain}
                    whatIf={editing === f.id ? <WhatIf analysis={analysis} finding={f} onClose={() => setEditing(null)} /> : null}
                    onWhatIf={f.severity !== 'green' ? () => setEditing((cur) => (cur === f.id ? null : f.id)) : undefined}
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
            <div className="tabpanel" role="tabpanel" id="report-panel" aria-labelledby="tab-redline">
              <div className="panel-actions">
                <p className="muted">Counter-proposals applied to {redline.length} clauses. Untick a finding to drop it from the redline. The Word file with tracked changes is the .docx button above.</p>
                <button className="btn ghost" onClick={download} disabled={!redline.length} data-testid="download-redline">
                  Download .html
                </button>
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

          {tab === 'dates' && (
            <div className="tabpanel" role="tabpanel" id="report-panel" aria-labelledby="tab-dates">
              <Deadlines clauses={analysis.clauses} docName={doc.name} disclaimer={DISCLAIMER} onClause={(id) => (setSel({ clause: id, finding: null }), showClause(id))} />
            </div>
          )}

          {tab === 'coverage' && (
            <div className="tabpanel" role="tabpanel" id="report-panel" aria-labelledby="tab-coverage">
              <Coverage clauses={analysis.clauses} findings={analysis.findings} onClause={(id) => (setSel({ clause: id, finding: null }), showClause(id))} />
            </div>
          )}

          {tab === 'email' && (
            <div className="tabpanel" role="tabpanel" id="report-panel" aria-labelledby="tab-email">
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
    </LawCtx.Provider>
  );
}

function FindingCard({ f, active, onFocus, included, onToggle, whatIf, onWhatIf, plain }: { f: Finding; active: boolean; onFocus: () => void; included: boolean; onToggle: () => void; whatIf?: ReactNode; onWhatIf?: () => void; plain?: boolean }) {
  const market = precedentFor(f);
  const simple = plain ? plainFor(f) : null;
  return (
    <div id={`card-${f.id}`} className={`card ${f.severity} ${active ? 'active' : ''}`} data-testid="finding" data-clause={f.clauseId} aria-current={active ? 'true' : undefined}>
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
      {simple ? (
        <p className="why plain" data-testid="plain-text">
          {simple}
        </p>
      ) : (
        <p className="why">
          {f.explanation}
          {plain && <span className="hint plain-none"> (No plain version: this finding came from the AI review.)</span>}
        </p>
      )}
      {market && (
        <p className={`market ${market.kind}`} data-testid="market-check">
          <span className="market-bar" aria-hidden>
            {market.kind === 'value' && <i style={{ left: `${Math.min(97, Math.max(3, market.below ?? 50))}%` }} />}
          </span>
          <span>
            {market.text} <abbr title={PRECEDENT_SOURCE}>Source: CUAD</abbr>
          </span>
        </p>
      )}
      <Law keys={[f.ruleId]} quote={f.quote} />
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
        {f.verified ? (
          <span className="verified" title="The quote was found verbatim in the contract">
            ✓ verbatim quote
          </span>
        ) : (
          <span className="unverified" title="This quote is not in the contract text" data-testid="unverified">
            ✗ quote not found
          </span>
        )}
        {f.favours === 'you' && <span className="fav">favours you</span>}
        {f.source === 'ai' && <span className="conf">confidence {Math.round(f.confidence * 100)}%</span>}
        {onWhatIf && (
          <button className="link small whatif-open" onClick={onWhatIf} aria-expanded={Boolean(whatIf)} data-testid="whatif-open">
            What if we rewrite it?
          </button>
        )}
      </div>
      {whatIf}
    </div>
  );
}

function ClauseBlock({ clause, findings, sel, onPick }: { clause: Clause; findings: Finding[]; sel: Selection; onPick: (clauseId: string, findingId: string | null) => void }) {
  const worst = findings.some((f) => f.severity === 'red') ? 'red' : findings.some((f) => f.severity === 'amber') ? 'amber' : findings.length ? 'green' : '';
  const segments = highlight(clause.text, findings);
  const active = sel?.clause === clause.id;
  const linked = findings.length > 0;
  // Mouse: anywhere on a flagged clause. Keyboard: the clause number button and each highlighted quote.
  const pickClause = () => {
    if (linked && !window.getSelection()?.toString()) onPick(clause.id, null);
  };
  return (
    <div id={`clause-${clause.id}`} data-testid={linked ? 'clause' : undefined} className={`clause ${worst} ${linked ? 'linked' : ''} ${active ? 'active' : ''}`} onClick={pickClause}>
      {clause.id !== '0' &&
        (linked ? (
          <button className="clause-id mono" aria-label={`Clause ${clause.id}: show its ${findings.length} finding${findings.length === 1 ? '' : 's'}`} aria-pressed={active}>
            {clause.id}
          </button>
        ) : (
          <span className="clause-id mono">{clause.id}</span>
        ))}
      <p>
        {segments.map((seg, i) => {
          const f = seg.f;
          if (!f) return <span key={i}>{seg.text}</span>;
          const pick = () => onPick(clause.id, f.id);
          return (
            <mark
              key={i}
              className={`${f.severity} ${active && (sel?.finding === null || sel?.finding === f.id) ? 'on' : ''}`}
              onClick={(e) => (e.stopPropagation(), pick())}
              title={f.title}
              tabIndex={0}
              role="button"
              aria-label={`${f.title}: show finding`}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), pick())}
            >
              {seg.text}
            </mark>
          );
        })}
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
