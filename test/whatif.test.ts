import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyze } from '../src/engine/analyze';
import { applyCounter, rescoreClause, tally } from '../src/engine/whatif';

const text = readFileSync(new URL('../samples/export-distribution.txt', import.meta.url), 'utf8');

describe('what-if live redline (rule engine only)', async () => {
  const a = await analyze(text, { youName: 'Supplier', useAi: false });
  const clause = (id: string) => a.clauses.find((c) => c.id === id)!.text;

  it('unchanged text: same score, not marked changed', () => {
    const r = rescoreClause(a, '4.2', clause('4.2'));
    expect(r.changed).toBe(false);
    expect(r.after.index).toBe(r.before.index);
    expect(tally(r.after.clause)).toEqual(tally(r.before.clause));
  });

  it('applying the §9.1 counter-proposal turns the red renewal flag green and lowers the index', () => {
    const f = a.findings.find((x) => x.clauseId === '9.1' && x.severity === 'red')!;
    const r = rescoreClause(a, '9.1', applyCounter(clause('9.1'), f));
    expect(r.changed).toBe(true);
    expect(tally(r.before.clause).red).toBe(1);
    expect(tally(r.after.clause).red).toBe(0);
    expect(r.after.index).toBeLessThan(r.before.index);
  });

  it('making a clause worse raises the clause flags', () => {
    const r = rescoreClause(a, '3.1', 'The Distributor shall pay each invoice within three hundred (300) days of receipt of the invoice and the Products.');
    expect(tally(r.after.clause).red).toBe(1);
  });

  it('applyCounter leaves text alone when the quote is missing', () => {
    expect(applyCounter('abc', { quote: 'zzz', suggestion: 'new' })).toBe('abc');
    expect(applyCounter('a zzz b', { quote: 'zzz', suggestion: 'new' })).toBe('a new b');
  });

  it('AI-only findings survive only while their quote is still in the text', () => {
    const withAi = { ...a, findings: [...a.findings, { ...a.findings[0], id: 'ai1', source: 'ai' as const, clauseId: '12.1', quote: clause('12.1') }] };
    expect(rescoreClause(withAi, '12.1', clause('12.1')).droppedAi).toBe(0);
    expect(rescoreClause(withAi, '12.1', 'Something else entirely, governed by the laws of Germany.').droppedAi).toBe(1);
  });
});
