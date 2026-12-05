import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyze } from '../src/engine/analyze';
import { PLAIN, plainFor, readingGrade } from '../src/engine/plain';
import { RULES } from '../src/engine/rules';

describe('plain-language toggle (hand-written per rule, no AI)', () => {
  it('every rule has a plain version and no unknown ids', () => {
    expect(Object.keys(PLAIN).sort()).toEqual(RULES.map((r) => r.id).sort());
  });

  it('plain text is easier to read than the rule explanations (Flesch-Kincaid)', async () => {
    const a = await analyze(readFileSync(new URL('../samples/export-distribution.txt', import.meta.url), 'utf8'), { youName: 'Supplier', useAi: false });
    const before = readingGrade(a.findings.map((f) => f.explanation).join(' '));
    const after = readingGrade(a.findings.map((f) => plainFor(f)!).join(' '));
    expect(a.findings.every((f) => plainFor(f))).toBe(true);
    expect(after).toBeLessThan(before - 3);
    expect(after).toBeLessThan(9);
  });

  it('adapts to severity and side; AI-only findings get none', () => {
    expect(plainFor({ ruleId: 'auto-renew', severity: 'red', favours: 'them' })).toMatch(/locked in/);
    expect(plainFor({ ruleId: 'liability-cap-low', severity: 'green', favours: 'you' })).toMatch(/in your favour/);
    expect(plainFor({ ruleId: 'payment-term', severity: 'green', favours: 'neutral' })).toMatch(/balanced/);
    expect(plainFor({ ruleId: undefined, severity: 'red', favours: 'them' })).toBeNull();
  });

  it('reading grade sanity', () => {
    expect(readingGrade('The cat sat on the mat.')).toBeLessThan(3);
    expect(readingGrade('Notwithstanding the foregoing, indemnification obligations shall survive termination indefinitely.')).toBeGreaterThan(15);
  });
});
