import { useRef, useState } from 'react';
import type { CUAD_SAMPLE } from '../recorded';
import type { LIBRARY, Sample } from '../samples';

interface Props {
  samples: Sample[];
  /** Real open-licence standard agreements (Common Paper, CC BY 4.0). */
  library: typeof LIBRARY;
  onTemplate: (s: (typeof LIBRARY)[number]) => void;
  cuad: typeof CUAD_SAMPLE;
  onSample: (s: Sample) => void;
  onDemo: () => void;
  /** Replays a real recorded Claude run (no network call). */
  onRecorded: (which: 'export' | 'cuad') => void;
  onCompareDemo: () => void;
  onCompare: (original: File, revised: File) => void;
  comparing: boolean;
  compareError: string | null;
  onFile: (f: File) => void;
  busy: boolean;
  /** OCR progress for scanned files ("Reading scanned page 2 of 5…"). */
  progress?: string | null;
  error: string | null;
}

const ACCEPT = '.pdf,.docx,.txt,.png,.jpg,.jpeg,.webp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,image/png,image/jpeg,image/webp';

export function Landing({ samples, library, onTemplate, cuad, onSample, onDemo, onRecorded, onCompareDemo, onCompare, comparing, compareError, onFile, busy, progress, error }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [original, setOriginal] = useState<File | null>(null);
  const [revised, setRevised] = useState<File | null>(null);
  const [over, setOver] = useState(false);

  return (
    <div className="landing">
      <div className="hero-wrap">
      <section className="hero">
        <p className="eyebrow">Contract risk radar</p>
        <h1>
          Read the fine print <em>before it reads you.</em>
        </h1>
        <p className="lede">Pick your side of the deal. ClauseRadar flags hidden penalties, currency risk and liability traps from <em>your</em> seat, backs every AI flag with a verbatim quote from the contract, and drafts the redline to send back.</p>
        <div className="demo-cta">
          <button className="btn primary demo-btn" onClick={onDemo} data-testid="demo" autoFocus>
            Load realistic sample <span aria-hidden>→</span>
          </button>
          <button className="link upload-link" onClick={() => input.current?.click()} disabled={busy} data-testid="upload-link">
            or upload your own contract
          </button>
        </div>
        <p className="demo-note">Fictional export contract · no upload, no AI call · not legal advice</p>
        <div className="recorded-cta">
          <button className="btn recorded-btn" onClick={() => onRecorded('export')} data-testid="demo-recorded">
            Same sample with a recorded Claude review <span aria-hidden>→</span>
          </button>
          <p className="demo-note">
            <span className="rec-dot" aria-hidden /> Recorded run · Claude Haiku 5.5 · 4 Dec 2026 · replayed through the live quote check, no API call
          </p>
        </div>
      </section>
      <figure className="specimen" aria-label="Example finding">
        <p className="spec-clause">
          <b>4.2</b>If delivery is delayed for any reason, the Supplier shall pay <mark className="red">liquidated damages of 2% of the order value per day of delay, without any cap.</mark>
        </p>
        <div className="spec-card">
          <span className="sev red">High risk</span> <span className="cat">Penalties · ✓ verbatim quote</span>
          <p className="spec-h">Uncapped penalty</p>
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
          <p className="drop-title" aria-live="polite" data-testid="drop-title">
            {busy ? progress ?? 'Reading your document…' : 'Drop a contract here'}
          </p>
          <p className="drop-sub">PDF, DOCX, TXT or a scan · read in your browser · max 10 MB</p>
          <button className="btn" onClick={() => input.current?.click()} disabled={busy}>
            Choose file
          </button>
          <input
            ref={input}
            type="file"
            accept={ACCEPT}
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
          <button className="sample real" onClick={() => onRecorded('cuad')} data-testid="sample-cuad">
            <span className="sample-tag real-tag">Real contract · CUAD, CC BY 4.0</span>
            <span className="sample-title">{cuad.title}</span>
            <span className="sample-who">{cuad.who}</span>
            <span className="sample-blurb">{cuad.blurb} Uses a recorded Claude run, no API call.</span>
            <span className="sample-go" aria-hidden>
              See recorded AI review →
            </span>
          </button>
          <p className="samples-label lib-label">
            Or a <strong>real open-licence template</strong> (lawyer-drafted standard terms):
          </p>
          {library.map((s) => (
            <button key={s.id} className="sample real" onClick={() => onTemplate(s)} data-testid={`sample-${s.id}`}>
              <span className="sample-tag real-tag">Open licence · Common Paper · CC BY 4.0</span>
              <span className="sample-title">{s.title}</span>
              <span className="sample-who">{s.who}</span>
              <span className="sample-blurb">{s.blurb}</span>
              <span className="sample-go" aria-hidden>
                Analyse →
              </span>
            </button>
          ))}
          <p className="hint lib-credit">
            Templates © Common Paper, Inc., <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>; markup removed, wording unchanged (<a href="https://github.com/CommonPaper" target="_blank" rel="noopener noreferrer">source</a>). Not affiliated with Common Paper.
          </p>
        </div>
      </section>

      <section className="versions" aria-labelledby="versions-title">
        <div className="versions-copy">
          <p className="eyebrow">Compare versions</p>
          <h2 id="versions-title">They sent back a revised draft. What changed, and who does it favour?</h2>
          <p>
            Upload the version you had and the one that came back. ClauseRadar lines the clauses up by number and wording, shows every edit side by side, runs the rules on both versions and gives each change a verdict from your seat: better, worse or neutral.
          </p>
          <button className="btn versions-demo" onClick={onCompareDemo} data-testid="demo-compare">
            Compare with revised draft <span aria-hidden>→</span>
          </button>
          <p className="demo-note">Fictional contract and fictional revised draft · rules only, no AI call</p>
        </div>
        <div className="versions-form">
          {(
            [
              ['original', 'Original', original, setOriginal],
              ['revised', 'Revised draft', revised, setRevised],
            ] as const
          ).map(([id, label, file, set]) => (
            <label key={id} className={`version-slot ${file ? 'set' : ''}`}>
              <span className="version-label">{label}</span>
              <span className="version-name">{file ? file.name : 'PDF, DOCX or TXT'}</span>
              <span className="btn version-pick" aria-hidden>
                {file ? 'Change' : 'Choose file'}
              </span>
              <input
                type="file"
                className="visually-hidden"
                accept={ACCEPT}
                data-testid={`compare-${id}`}
                aria-label={`${label} version`}
                onChange={(e) => {
                  set(e.target.files?.[0] ?? null);
                  e.target.value = '';
                }}
              />
            </label>
          ))}
          <button className="btn versions-go" disabled={!original || !revised || comparing} onClick={() => original && revised && onCompare(original, revised)} data-testid="compare-run">
            {comparing ? 'Reading both versions…' : 'Compare versions'}
          </button>
          {compareError && (
            <p className="error" role="alert" data-testid="compare-error">
              {compareError}
            </p>
          )}
        </div>
      </section>

      <section className="how" aria-labelledby="how-title">
        <h2 id="how-title">How a scan works</h2>
        <ol>
          <li>
            <b>Parse locally</b>
            <span>PDF/DOCX text is extracted in your browser and split into numbered clauses. Scans and photos are read with on-device OCR: the image never leaves your browser.</span>
          </li>
          <li>
            <b>Rule engine</b>
            <span>36 deterministic checks with numeric thresholds, run from the point of view of <em>your</em> party, fully offline. Each flag gets a market check against 510 real contracts (CUAD).</span>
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
