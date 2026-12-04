import { useRef, useState } from 'react';
import type { Sample } from '../samples';

interface Props {
  samples: Sample[];
  onSample: (s: Sample) => void;
  onDemo: () => void;
  onFile: (f: File) => void;
  busy: boolean;
  error: string | null;
}

export function Landing({ samples, onSample, onDemo, onFile, busy, error }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  return (
    <div className="landing">
      <div className="hero-wrap">
      <section className="hero">
        <p className="eyebrow">Contract risk radar · for exporters, SaaS buyers &amp; freelancers</p>
        <h1>
          Read the fine print <em>before it reads you.</em>
        </h1>
        <p className="lede">
          Drop in a contract. ClauseRadar flags hidden penalties, currency risk and IP or liability traps as red, amber or green — every flag pinned to a verbatim clause — and drafts the counter-proposal redline and e-mail you can send back.
        </p>
        <div className="demo-cta">
          <button className="btn primary demo-btn" onClick={onDemo} data-testid="demo" autoFocus>
            Load realistic sample demo <span aria-hidden>→</span>
          </button>
          <span className="demo-note">One click · fictional export contract · full results in ~1 s · no upload, no AI call</span>
        </div>
      </section>
      <figure className="specimen" aria-label="Example finding">
        <p className="spec-clause">
          <b>4.2</b>If delivery is delayed for any reason, the Supplier shall pay <mark className="red">liquidated damages of 2% of the order value per day of delay, without any cap.</mark>
        </p>
        <div className="spec-card">
          <span className="sev red">High risk</span> <span className="cat">Penalties · ✓ verbatim quote</span>
          <h3>Uncapped penalty</h3>
          <p>After ~50 days of delay the penalty eats 100% of the order value.</p>
        </div>
        <p className="spec-redline">
          <del>2% of the order value per day of delay, without any cap</del> <ins>0.5% per full week, capped at 5% of the delayed goods</ins>
        </p>
      </figure>
      </div>

      <section className="intake">
        <div
          className={`drop ${over ? 'over' : ''} ${busy ? 'busy' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            const f = e.dataTransfer.files?.[0];
            if (f) onFile(f);
          }}
        >
          <div className="drop-icon" aria-hidden>
            <svg viewBox="0 0 40 48" width="36" height="44">
              <path d="M4 2h22l10 10v34H4z" fill="none" stroke="currentColor" strokeWidth="2" />
              <path d="M26 2v10h10" fill="none" stroke="currentColor" strokeWidth="2" />
              <path d="M11 22h18M11 28h18M11 34h11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>
          <p className="drop-title">{busy ? 'Reading your document…' : 'Drop a contract here'}</p>
          <p className="drop-sub">PDF, DOCX or TXT · parsed in your browser · max 10 MB</p>
          <button className="btn primary" onClick={() => input.current?.click()} disabled={busy}>
            Choose file
          </button>
          <input
            ref={input}
            type="file"
            accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
            hidden
            data-testid="file-input"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onFile(f);
              e.target.value = '';
            }}
          />
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="samples">
          <p className="samples-label">
            No contract handy? Try a <strong>fictional sample</strong>:
          </p>
          {samples.map((s) => (
            <button key={s.id} className="sample" onClick={() => onSample(s)} data-testid={`sample-${s.id}`}>
              <span className="sample-tag">Fictional sample</span>
              <span className="sample-title">{s.title}</span>
              <span className="sample-who">{s.who}</span>
              <span className="sample-blurb">{s.blurb}</span>
              <span className="sample-go" aria-hidden>
                Analyse →
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="how" aria-labelledby="how-title">
        <h2 id="how-title">How a scan works</h2>
        <ol>
          <li>
            <b>Parse locally</b>
            <span>PDF/DOCX text is extracted in your browser and split into numbered clauses.</span>
          </li>
          <li>
            <b>Rule engine</b>
            <span>25 deterministic checks with numeric thresholds — works fully offline, from the point of view of <em>your</em> party.</span>
          </li>
          <li>
            <b>Claude reviews</b>
            <span>Redacted clauses go to Claude Haiku 5.5, which explains each risk, finds what rules missed and drafts balanced wording.</span>
          </li>
          <li>
            <b>Quote check</b>
            <span>Every new AI finding has to quote the contract word for word. A finding whose quote is not in the document is discarded and listed. The check proves the quote exists, not that the explanation is right.</span>
          </li>
        </ol>
      </section>
    </div>
  );
}
