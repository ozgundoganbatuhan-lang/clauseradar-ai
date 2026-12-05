import { useEffect, useMemo, useRef, useState } from 'react';
import type { AiRequest, AiResponse, CompareAiRequest, CompareAiResponse } from './engine/ai-contract';
import { analyze, prepare } from './engine/analyze';
import type { Analysis } from './engine/types';
import { extractText } from './parse/extract';
import { CUAD_SAMPLE, loadRecorded, recordedLabel } from './recorded';
import { REVISED_SAMPLE, SAMPLES } from './samples';
import { Compare } from './ui/Compare';
import { Landing } from './ui/Landing';
import { Results } from './ui/Results';
import { Setup } from './ui/Setup';
import { Scanning } from './ui/Scanning';
import { Logo } from './ui/Logo';

export const DISCLAIMER =
  'Not legal advice. ClauseRadar flags common risk patterns and drafts wording for discussion. It can miss issues or be wrong — have a qualified lawyer review important contracts before you sign.';

type Stage = 'landing' | 'setup' | 'scanning' | 'results' | 'compare';

export interface Doc {
  name: string;
  text: string;
  sample?: boolean;
  /** A real third-party contract (CUAD), not one of our fictional samples. */
  real?: boolean;
  suggestedYou?: string;
  /** Text read from a scan with on-device OCR: mean confidence (0-100) and pages read. */
  ocr?: { confidence: number; pages: number; skipped: number };
}

type Health = { ai: boolean; model?: string } | null;
/** What the scan screen should say: a live AI call, a replayed recorded AI run, or rules only. */
type ScanMode = 'ai' | 'recorded' | 'offline';

async function postAi<Req, Res>(req: Req): Promise<Res> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 75_000);
  try {
    const res = await fetch('/api/analyze', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(req), signal: ctrl.signal });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `AI service returned ${res.status}`);
    return body as Res;
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw new Error('AI took too long — showing offline rules.');
    if (e instanceof TypeError) throw new Error('AI service unreachable — showing offline rules.');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

const callAi = (req: AiRequest) => postAi<AiRequest, AiResponse>(req);
const callCompareAi = (req: CompareAiRequest) => postAi<CompareAiRequest, CompareAiResponse>(req);

export default function App() {
  const [stage, setStage] = useState<Stage>('landing');
  const [doc, setDoc] = useState<Doc | null>(null);
  const [you, setYou] = useState<string | null>(null);
  const [useAi, setUseAi] = useState(true);
  const [health, setHealth] = useState<Health>(null);
  const [result, setResult] = useState<Analysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [pair, setPair] = useState<{ before: Doc; after: Doc; you: string | null } | null>(null);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);
  const [scan, setScan] = useState<{ mode: ScanMode; clauses: number }>({ mode: 'offline', clauses: 0 });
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
      const x = await extractText(file, setProgress);
      if (x.text.trim().length < 200) throw new Error('Could not find enough text in this file to analyse.');
      openDoc({ name: x.name, text: x.text, ocr: x.ocr });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read this file.');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  /** Clause count shown while scanning: the preamble is not a clause, matching the results header. */
  const countClauses = (text: string) => prepare(text).clauses.filter((c) => c.id !== '0').length;

  const run = async (override?: { doc: Doc; you: string | null; offline: boolean }) => {
    const d = override?.doc ?? doc;
    if (!d) return;
    const aiOn = !override?.offline && useAi && Boolean(health?.ai);
    setScan({ mode: aiOn ? 'ai' : 'offline', clauses: countClauses(d.text) });
    setStage('scanning');
    const [a] = await Promise.all([
      analyze(d.text, { youName: override ? override.you : you, useAi: aiOn, callAi, guardDemo: Boolean(override) }),
      new Promise((r) => setTimeout(r, override ? 700 : 1200)), // let the scan animation read as a step, not a flicker
    ]);
    if (override) {
      a.meta.offlineReason = 'Instant demo — deterministic offline rules, no AI call.';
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

  /**
   * One click: a real Claude review recorded on 4 Dec 2026 (docs/eval/ai-responses.json), replayed through the same
   * redaction → merge → quote/number checks as a live call. No network call, no API spend.
   */
  const runRecorded = async (which: 'export' | 'cuad') => {
    const s = which === 'cuad' ? CUAD_SAMPLE : (SAMPLES.find((x) => x.id === 'export') ?? SAMPLES[0]);
    const d: Doc = { name: s.title, text: s.text, sample: which !== 'cuad', real: which === 'cuad', suggestedYou: s.you };
    setDoc(d);
    setYou(s.you);
    setError(null);
    setScan({ mode: 'recorded', clauses: countClauses(d.text) });
    setStage('scanning');
    try {
      const [rec] = await Promise.all([loadRecorded(s.id), new Promise((r) => setTimeout(r, 1400))]);
      const a = await analyze(d.text, { youName: s.you, useAi: true, callAi: async () => rec.response });
      if (a.meta.mode === 'ai') a.meta.recorded = { at: rec.at, label: recordedLabel(rec.at) };
      setResult(a);
      setStage('results');
      window.scrollTo({ top: 0 });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the recorded run.');
      setStage('landing');
    }
  };

  /** Compare two versions: both files are parsed in the browser; the comparison itself is rules only. */
  const onCompareFiles = async (original: File, revised: File) => {
    setCompareError(null);
    setComparing(true);
    try {
      const [a, b] = await Promise.all([extractText(original), extractText(revised)]);
      if (a.text.trim().length < 200 || b.text.trim().length < 200) throw new Error('Could not find enough text in one of the files to compare.');
      setPair({ before: { name: a.name, text: a.text }, after: { name: b.name, text: b.text }, you: null });
      setStage('compare');
      window.scrollTo({ top: 0 });
    } catch (e) {
      setCompareError(e instanceof Error ? e.message : 'Could not read these files.');
    } finally {
      setComparing(false);
    }
  };

  /** One click: the fictional export sample against its fictional revised draft. No upload, no AI call. */
  const runCompareDemo = () => {
    const s = SAMPLES.find((x) => x.id === REVISED_SAMPLE.of) ?? SAMPLES[0];
    setPair({ before: { name: s.title, text: s.text, sample: true, suggestedYou: s.you }, after: { name: REVISED_SAMPLE.title, text: REVISED_SAMPLE.text, sample: true, suggestedYou: s.you }, you: s.you });
    setStage('compare');
    window.scrollTo({ top: 0 });
  };

  const reset = () => {
    setStage('landing');
    setDoc(null);
    setResult(null);
    setPair(null);
    setCompareError(null);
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
          {stage === 'results' && result?.meta.recorded ? (
            <span className="status rec" data-testid="ai-status" title="A stored Claude response is replayed through the live checks; no API call is made.">
              <i aria-hidden />
              Recorded run · no API call
            </span>
          ) : (
            <span className={`status ${health?.ai ? 'on' : 'off'}`} data-testid="ai-status">
              <i aria-hidden />
              {health === null ? 'Checking AI…' : health.ai ? `AI online · ${prettyModel(health.model)}` : 'Offline rules engine'}
            </span>
          )}
        </div>
      </header>
      <div className="disclaimer" role="note">
        <strong>Not legal advice.</strong> {DISCLAIMER.replace('Not legal advice. ', '')}
      </div>

      <main>
        {stage === 'landing' && <Landing samples={SAMPLES} cuad={CUAD_SAMPLE} onDemo={runDemo} onRecorded={(w) => void runRecorded(w)} onCompareDemo={runCompareDemo} onCompare={onCompareFiles} comparing={comparing} compareError={compareError} onSample={(s) => openDoc({ name: s.title, text: s.text, sample: true, suggestedYou: s.you })} onFile={onFile} busy={busy} progress={progress} error={error} />}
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
        {stage === 'scanning' && <Scanning mode={scan.mode} clauses={scan.clauses} />}
        {stage === 'compare' && pair && (
          <Compare key={`${pair.before.name}|${pair.after.name}`} before={pair.before} after={pair.after} initialYou={pair.you} aiAvailable={Boolean(health?.ai)} callAi={callCompareAi} onRestart={reset} onScanRevised={() => openDoc(pair.after)} />
        )}
        {stage === 'results' && result && doc && <Results key={`${doc.name}|${result.meta.mode}|${result.meta.recorded?.at ?? ''}`} doc={doc} analysis={result} onRestart={reset} onRerun={() => setStage('setup')} onRecorded={doc.sample && doc.name === SAMPLES[0].title ? () => void runRecorded('export') : undefined} />}
      </main>

      <footer className="foot">
        <p>{DISCLAIMER}</p>
        <p>
          Sample contracts, including the revised draft used by the compare demo, are fictional and written for this demo. The one real contract is an unmodified distributor agreement from the CUAD v1 dataset (The Atticus Project, CC BY 4.0), originally a public SEC filing. Documents are parsed in your browser; with AI on, only the clause text is sent to Anthropic's API, after e-mail addresses, phone numbers, IBANs, labelled tax IDs and the party names defined in the preamble are replaced with placeholders. Other names and addresses are not replaced. MIT licensed.
        </p>
      </footer>
    </div>
  );
}

export const prettyModel = (m?: string) => (m ? m.replace('claude-', 'Claude ').replace(/-(\d)-(\d)$/, ' $1.$2').replace('haiku', 'Haiku').replace('sonnet', 'Sonnet').replace('opus', 'Opus') : 'Claude');
