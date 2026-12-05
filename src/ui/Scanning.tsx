import { useEffect, useState } from 'react';
import { RULES } from '../engine/rules';

type Mode = 'ai' | 'recorded' | 'offline';

const STEPS: Record<Mode, string[]> = {
  ai: ['Splitting clauses', `Running ${RULES.length} rule checks`, 'Redacting identifiers', 'Claude is reviewing clauses', 'Verifying every quote'],
  recorded: ['Splitting clauses', `Running ${RULES.length} rule checks`, 'Redacting identifiers', 'Loading the recorded Claude response', 'Verifying every quote'],
  offline: ['Splitting clauses', `Running ${RULES.length} rule checks`, 'Scoring risk', 'Drafting redline'],
};
const NOTE: Record<Mode, string | null> = {
  ai: 'AI review usually takes 10–25 seconds.',
  recorded: 'Replaying a real Claude run recorded on 4 Dec 2026 — no live AI call.',
  offline: 'Rules only — no AI call.',
};

export function Scanning({ mode, clauses }: { mode: Mode; clauses: number }) {
  const steps = STEPS[mode];
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((x) => Math.min(x + 1, steps.length - 1)), mode === 'ai' ? 1600 : 280);
    return () => clearInterval(t);
  }, [mode, steps.length]);
  return (
    <section className="scanning" aria-live="polite" data-testid="scanning" data-mode={mode}>
      <div className="radar" aria-hidden>
        <div className="sweep" />
        <span className="blip b1" />
        <span className="blip b2" />
        <span className="blip b3" />
      </div>
      <h2>Scanning {clauses} clauses…</h2>
      <ol className="steps">
        {steps.map((s, k) => (
          <li key={s} className={k < i ? 'done' : k === i ? 'now' : ''}>
            {s}
          </li>
        ))}
      </ol>
      {NOTE[mode] && <p className="muted">{NOTE[mode]}</p>}
    </section>
  );
}
