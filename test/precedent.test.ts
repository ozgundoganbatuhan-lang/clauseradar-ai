import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyze } from '../src/engine/analyze';
import { precedentFor } from '../src/engine/precedent';
import data from '../src/engine/precedents.json';

describe('market check (CUAD precedent)', () => {
  it('ships the CUAD distributions with their sample sizes', () => {
    expect(data.contracts).toBe(510);
    expect(data.metrics.renewalNoticeDays.values.length).toBeGreaterThanOrEqual(50);
    const v = data.metrics.renewalNoticeDays.values;
    expect([...v].sort((a, b) => a - b)).toEqual(v);
  });

  it('places a 180-day renewal notice in the CUAD distribution, citing n and the median', async () => {
    const a = await analyze(readFileSync('samples/export-distribution.txt', 'utf8'), { youName: 'Supplier', useAi: false });
    const renew = a.findings.find((f) => f.ruleId === 'auto-renew')!;
    const p = precedentFor(renew)!;
    expect(p.kind).toBe('value');
    expect(p.n).toBe(data.metrics.renewalNoticeDays.values.length);
    expect(p.text).toMatch(new RegExp(`^Market check: ${p.n} CUAD contracts state a notice period to stop a renewal; this one \\(180 days\\) is (longer|shorter) than in \\d+% of them \\(median \\d+ days\\)\\.$`));
    const share = data.metrics.renewalNoticeDays.values.filter((x) => x < 180).length / p.n;
    expect(p.below).toBe(Math.round(100 * share));
  });

  it('falls back to how common the clause type is, and stays silent for neutral notes', async () => {
    const a = await analyze(readFileSync('samples/export-distribution.txt', 'utf8'), { youName: 'Supplier', useAi: false });
    const ld = precedentFor(a.findings.find((f) => f.ruleId === 'ld-uncapped')!)!;
    expect(ld.kind).toBe('prevalence');
    expect(ld.text).toBe(`Market check: ${data.prevalence['Liquidated Damages']} of 510 CUAD contracts (${Math.round((100 * data.prevalence['Liquidated Damages']) / 510)}%) contain a liquidated-damages clause.`);
    const green = a.findings.find((f) => f.severity === 'green' && f.favours !== 'you');
    if (green) expect(precedentFor(green)).toBeNull();
    expect(precedentFor(a.findings.find((f) => f.ruleId === 'payment-term')!)).toBeNull(); // CUAD has no payment-term annotation
  });
});
