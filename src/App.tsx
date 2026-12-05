import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { AiRequest, AiResponse, CompareAiRequest, CompareAiResponse } from './engine/ai-contract';
import { analyze, prepare } from './engine/analyze';
import type { Analysis } from './engine/types';
import { extractText } from './parse/extract';
import { SHARE_PREFIX } from './engine/share-prefix';
import { CUAD_SAMPLE, loadRecorded, recordedLabel } from './recorded';
import { LIBRARY, REVISED_SAMPLE, SAMPLES } from './samples';
import { Landing } from './ui/Landing';
import { Setup } from './ui/Setup';
import { Scanning } from './ui/Scanning';
import { Logo } from './ui/Logo';

// Report screens are split out of the first-load bundle: the landing page does not need them.
const Results = lazy(() => import('./ui/Results').then((m) => ({ default: m.Results })));
const Compare = lazy(() => import('./ui/Compare').then((m) => ({ default: m.Compare })));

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
  /** Opened from a shareable link (#r=...): the report came from the URL fragment, not from a scan here. */
  shared?: boolean;
  /** Open-licence template from the sample library: its attribution line. */
  template?: string;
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

  // Warm the report chunk once the landing page is idle, so the one-click demo still opens instantly.
  useEffect(() => {
    const t = setTimeout(() => void import('./ui/Results'), 1200);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    fetch('/api/analyze')
      .then((r) => (r.ok ? r.json() : { ai: false }))
      .then((h) => setHealth(h))
      .catch(() => setHealth({ ai: false }));
  }, []);

  // Shareable link: the whole report lives in the URL fragment, which the browser never sends to a server.
  useEffect(() => {
    const open = async () => {
      if (!location.hash.startsWith(SHARE_PREFIX)) return;
      const { decodeShare } = await import('./engine/share');
      const got = await decodeShare(location.hash);
      if (!got) {
        setError('This shared report link is damaged or incomplete, so it could not be opened.');
        setStage('landing');
        return;
      }
      setDoc({ name: got.doc.name, text: got.text, sample: got.doc.sample, real: got.doc.real, template: got.doc.template, shared: true });
      setYou(got.analysis.you?.name ?? null);
      setResult(got.analysis);
      setStage('results');
      window.scrollTo({ top: 0 });
    };
    void open();
    const onHash = () => void open();
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Leaving a shared report (new scan, demo, compare) drops the old fragment so a reload does not reopen it.
  useEffect(() => {
    if (doc && !doc.shared && location.hash.startsWith(SHARE_PREFIX)) history.replaceState(null, '', location.pathname + location.search);
  }, [doc]);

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
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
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
        <Suspense fallback={<p className="muted" role="status" style={{ padding: 32 }}>Loading the report…</p>}>
        {stage === 'landing' && <Landing samples={SAMPLES} cuad={CUAD_SAMPLE} onDemo={runDemo} onRecorded={(w) => void runRecorded(w)} onCompareDemo={runCompareDemo} onCompare={onCompareFiles} comparing={comparing} compareError={compareError} library={LIBRARY} onTemplate={(s) => void s.load().then((text) => openDoc({ name: s.title, text, template: s.attribution, suggestedYou: s.you || undefined }))} onSample={(s) => openDoc({ name: s.title, text: s.text, sample: true, suggestedYou: s.you })} onFile={onFile} busy={busy} progress={progress} error={error} />}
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
        </Suspense>
      </main>

      <footer className="foot">
        <p>{DISCLAIMER}</p>
        <p>
          Sample contracts, including the revised draft used by the compare demo, are fictional and written for this demo. The open-licence templates are Common Paper standard terms (CC BY 4.0; markup removed, wording unchanged). The one real contract is an unmodified distributor agreement from the CUAD v1 dataset (The Atticus Project, CC BY 4.0), originally a public SEC filing. Documents are parsed in your browser; with AI on, only the clause text is sent to Anthropic's API, after e-mail addresses, phone numbers, IBANs, labelled tax IDs and the party names defined in the preamble are replaced with placeholders. Other names and addresses are not replaced. MIT licensed.
        </p>
      </footer>
    </div>
  );
}

export const prettyModel = (m?: string) => (m ? m.replace('claude-', 'Claude ').replace(/-(\d)-(\d)$/, ' $1.$2').replace('haiku', 'Haiku').replace('sonnet', 'Sonnet').replace('opus', 'Opus') : 'Claude');
