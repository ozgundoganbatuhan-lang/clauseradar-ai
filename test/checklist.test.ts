import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyze } from '../src/engine/analyze';
import { buildChecklist } from '../src/engine/checklist';
import { extractDeadlines } from '../src/engine/deadlines';

describe('before-you-sign checklist', () => {
  it('red → fix, amber → push back, deadlines → calendar, from the findings only', async () => {
    const a = await analyze(readFileSync(new URL('../samples/export-distribution.txt', import.meta.url), 'utf8'), { youName: 'Supplier', useAi: false });
    const c = buildChecklist(a, extractDeadlines(a.clauses, '2027-01-01'));
    const [fix, push, dates] = c.sections;
    expect(fix.items.length).toBe(14);
    expect(push.items.length).toBe(3);
    expect(dates.items.find((d) => d.clauseId === '9.1' && d.title.startsWith('2029-07-05'))).toBeTruthy();
    expect(fix.items.find((i) => i.clauseId === '4.2')!.action).toMatch(/cap/i);
    for (const i of [...fix.items, ...push.items]) expect(a.clauses.find((x) => x.id === i.clauseId)!.text).toContain(i.quote.replace(/…$/, ''));
    expect(c.always.join(' ')).toMatch(/not legal advice/);
  });
});
