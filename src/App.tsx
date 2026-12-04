import { useEffect, useMemo, useRef, useState } from 'react';
import type { AiRequest, AiResponse } from './engine/ai-contract';
import { analyze, prepare } from './engine/analyze';
import type { Analysis } from './engine/types';
import { extractText } from './parse/extract';
import { SAMPLES } from './samples';
import { Landing } from './ui/Landing';
import { Results } from './ui/Results';
import { Setup } from './ui/Setup';
import { Scanning } from './ui/Scanning';
import { Logo } from './ui/Logo';

export const DISCLAIMER =
  'Not legal advice. ClauseRadar flags common risk patterns and drafts wording for discussion. It can miss issues or be wrong — have a qualified lawyer review important contracts before you sign.';

type Stage = 'landing' | 'setup' | 'scanning' | 'results';

export interface Doc {
  name: string;
  text: string;
  sample?: boolean;
  suggestedYou?: string;
}

type Health = { ai: boolean; model?: string } | null;

async function callAi(req: AiRequest): Promise<AiResponse> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 75_000);
  try {
    const res = await fetch('/api/analyze', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(req), signal: ctrl.signal });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `AI service returned ${res.status}`);
    return body as AiResponse;
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw new Error('AI took too long — showing offline rules.');
    if (e instanceof TypeError) throw new Error('AI service unreachable — showing offline rules.');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export default function App() {
  const [stage, setStage] = useState<Stage>('landing');
  const [doc, setDoc] = useState<Doc | null>(null);
  const [you, setYou] = useState<string | null>(null);
  const [useAi, setUseAi] = useState(true);
  const [health, setHealth] = useState<Health>(null);
  const [result, setResult] = useState<Analysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch('/api/analyze')
      .then((r) => (r.ok ? r.json() : { ai: false }))
      .then((h) => setHealth(h))
      .catch(() => setHealth({ ai: false }));
  }, []);

  const prepared = useMemo(() => (doc ? prepare(doc.text) : null), [doc]);

  const openDoc = (d: Doc) => {
    setDoc(d);
    setError(null);
    const parties = prepare(d.text).parties;
    setYou(d.suggestedYou && parties.some((p) => p.name === d.suggestedYou) ? d.suggestedYou : null);
    setStage('setup');
    topRef.current?.scrollIntoView();
  };

  const onFile = async (file: File) => {
    setError(null);
    setBusy(true);
    try {
      const x = await extractText(file);
      if (x.text.trim().length < 200) throw new Error('Could not find enough text in this file to analyse.');
      openDoc({ name: x.name, text: x.text });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read this file.');
    } finally {
      setBusy(false);
    }
  };

  const run = async (override?: { doc: Doc; you: string | null; offline: boolean }) => {
    const d = override?.doc ?? doc;
    if (!d) return;
    setStage('scanning');
    const aiOn = !override?.offline && useAi && Boolean(health?.ai);
    const [a] = await Promise.all([
      analyze(d.text, { youName: override ? override.you : you, useAi: aiOn, callAi, guardDemo: Boolean(override) }),
      new Promise((r) => setTimeout(r, override ? 700 : 1200)), // let the scan animation read as a step, not a flicker
    ]);
    if (override) {
      a.meta.offlineReason = 'Instant demo — deterministic offline rules, no AI call. Switch AI on from the setup screen to add Claude.';
      setResult(a);
      setStage('results');
      window.scrollTo({ top: 0 });
      return;
    }
    if (useAi && !health?.ai && !a.meta.offlineReason) a.meta.offlineReason = 'No AI key configured on this server — offline rules only.';
    setResult(a);
    setStage('results');
    window.scrollTo({ top: 0 });
  };

  /** One click: realistic sample → full offline results in ~1 s, no upload, no AI call. */
  const runDemo = () => {
    const s = SAMPLES.find((x) => x.id === 'export') ?? SAMPLES[0];
    const d: Doc = { name: s.title, text: s.text, sample: true, suggestedYou: s.you };
    setDoc(d);
    setYou(s.you);
    setError(null);
    void run({ doc: d, you: s.you, offline: true });
  };

  const reset = () => {
    setStage('landing');
    setDoc(null);
    setResult(null);
  };

  return (
    <div className="app" ref={topRef}>
      <header className="topbar">
        <button className="brand" onClick={reset} aria-label="ClauseRadar home">
          <Logo />
          <span className="wordmark">
            Clause<span>Radar</span>
          </span>
        </button>
        <div className="topbar-right">
          <span className={`status ${health?.ai ? 'on' : 'off'}`} data-testid="ai-status">
            <i aria-hidden />
            {health === null ? 'Checking AI…' : health.ai ? `AI online · ${prettyModel(health.model)}` : 'Offline rules engine'}
          </span>
        </div>
      </header>
      <div className="disclaimer" role="note">
        <strong>Not legal advice.</strong> {DISCLAIMER.replace('Not legal advice. ', '')}
      </div>

      <main>
        {stage === 'landing' && <Landing samples={SAMPLES} onDemo={runDemo} onSample={(s) => openDoc({ name: s.title, text: s.text, sample: true, suggestedYou: s.you })} onFile={onFile} busy={busy} error={error} />}
        {stage === 'setup' && doc && prepared && (
          <Setup
            doc={doc}
            prepared={prepared}
            you={you}
            setYou={setYou}
            useAi={useAi}
            setUseAi={setUseAi}
            aiAvailable={Boolean(health?.ai)}
            onRun={() => run()}
            onBack={reset}
          />
        )}
        {stage === 'scanning' && <Scanning ai={useAi && Boolean(health?.ai)} clauses={prepared?.clauses.length ?? 0} />}
        {stage === 'results' && result && doc && <Results doc={doc} analysis={result} onRestart={reset} onRerun={() => setStage('setup')} />}
      </main>

      <footer className="foot">
        <p>{DISCLAIMER}</p>
        <p>
          Sample contracts are fictional and written for this demo. Documents are parsed in your browser; with AI on, only the clause text is sent to Anthropic's API, after e-mail addresses, phone numbers, IBANs, labelled tax IDs and the party names defined in the preamble are replaced with placeholders. Other names and addresses are not replaced. MIT licensed.
        </p>
      </footer>
    </div>
  );
}

export const prettyModel = (m?: string) => (m ? m.replace('claude-', 'Claude ').replace(/-(\d)-(\d)$/, ' $1.$2').replace('haiku', 'Haiku').replace('sonnet', 'Sonnet').replace('opus', 'Opus') : 'Claude');
