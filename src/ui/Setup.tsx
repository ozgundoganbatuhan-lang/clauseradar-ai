import type { Doc } from '../App';
import type { prepare } from '../engine/analyze';
import { languageWarning } from '../engine/language';

interface Props {
  doc: Doc;
  prepared: ReturnType<typeof prepare>;
  you: string | null;
  setYou: (v: string | null) => void;
  useAi: boolean;
  setUseAi: (v: boolean) => void;
  aiAvailable: boolean;
  onRun: () => void;
  onBack: () => void;
}

export function Setup({ doc, prepared, you, setYou, useAi, setUseAi, aiAvailable, onRun, onBack }: Props) {
  const words = prepared.text.split(/\s+/).length;
  const numbered = prepared.clauses.filter((c) => c.id !== '0').length;
  const langWarning = languageWarning(prepared.language);
  return (
    <section className="setup">
      <button className="link back" onClick={onBack}>
        ← Choose another document
      </button>
      {langWarning && (
        <p className="lang-warning" role="alert" data-testid="language-warning">
          <strong>Language not supported.</strong> {langWarning}
        </p>
      )}
      {doc.ocr && (
        <p className="ocr-note" role="note" data-testid="ocr-note">
          <strong>Read from a scan on your device.</strong> {doc.ocr.pages} page{doc.ocr.pages === 1 ? '' : 's'} recognised with in-browser OCR (mean confidence {doc.ocr.confidence}%); the image was not uploaded.
          {doc.ocr.skipped > 0 && ` Only the first ${doc.ocr.pages} pages were read; ${doc.ocr.skipped} more were skipped.`} OCR can misread numbers: check amounts, days and percentages against the original.
        </p>
      )}
      <div className="setup-card">
        <div className="setup-doc">
          {doc.sample && <span className="sample-tag">Fictional sample</span>}
          <h2>{doc.name}</h2>
          <p className="muted mono">
            {numbered} clauses · {words.toLocaleString()} words
          </p>
          <pre className="peek" aria-label="Document preview">
            {prepared.text.slice(0, 700)}
            {prepared.text.length > 700 ? '…' : ''}
          </pre>
        </div>

        <div className="setup-form">
          <fieldset>
            <legend>Which party are you?</legend>
            <p className="hint">Risk is relative — a liability cap that protects one side hurts the other. ClauseRadar scores every clause from your seat.</p>
            <div className="chips" role="radiogroup">
              {prepared.parties.map((p) => (
                <button key={p.name} role="radio" aria-checked={you === p.name} className={`chip ${you === p.name ? 'on' : ''}`} onClick={() => setYou(p.name)} data-testid={`party-${p.name}`}>
                  {p.name}
                  <small>{p.side === 'provider' ? 'sells / delivers' : 'buys / pays'}</small>
                </button>
              ))}
              <button role="radio" aria-checked={you === null} className={`chip ${you === null ? 'on' : ''}`} onClick={() => setYou(null)}>
                Neutral review
                <small>no side</small>
              </button>
            </div>
          </fieldset>

          <fieldset>
            <legend>AI review</legend>
            <label className={`toggle ${!aiAvailable ? 'disabled' : ''}`}>
              <input type="checkbox" checked={useAi && aiAvailable} disabled={!aiAvailable} onChange={(e) => setUseAi(e.target.checked)} data-testid="ai-toggle" />
              <span className="track" aria-hidden>
                <span />
              </span>
              <span>
                {aiAvailable ? 'Ask Claude to explain, extend and draft (recommended)' : 'AI unavailable on this server — the offline rule engine will run'}
              </span>
            </label>
            <p className="hint">
              {useAi && aiAvailable
                ? 'Only clause text is sent, after e-mail addresses, phone numbers, IBANs, labelled tax IDs and the party names defined in the preamble are replaced with placeholders. Other names and addresses are not replaced. Turn this off to keep everything on your device.'
                : 'Nothing leaves your device. You still get red/amber/green flags, the redline and an e-mail draft from the rule engine.'}
            </p>
          </fieldset>

          <button className="btn primary big" onClick={onRun} data-testid="analyze">
            Scan contract
          </button>
        </div>
      </div>
    </section>
  );
}
