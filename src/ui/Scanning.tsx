import { useEffect, useState } from 'react';

const STEPS_AI = ['Splitting clauses', 'Running 25 rule checks', 'Redacting identifiers', 'Claude is reviewing clauses', 'Verifying every quote'];
const STEPS_OFF = ['Splitting clauses', 'Running 25 rule checks', 'Scoring risk', 'Drafting redline'];

export function Scanning({ ai, clauses }: { ai: boolean; clauses: number }) {
  const steps = ai ? STEPS_AI : STEPS_OFF;
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((x) => Math.min(x + 1, steps.length - 1)), ai ? 1600 : 280);
    return () => clearInterval(t);
  }, [ai, steps.length]);
  return (
    <section className="scanning" aria-live="polite">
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
      {ai && <p className="muted">AI review usually takes 10–25 seconds.</p>}
    </section>
  );
}
