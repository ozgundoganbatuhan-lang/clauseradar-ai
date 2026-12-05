import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { prepare } from '../src/engine/analyze';
import { addPeriod, durations, extractDeadlines, toIcs } from '../src/engine/deadlines';

const load = (f: string) => prepare(readFileSync(new URL(`../samples/${f}`, import.meta.url), 'utf8')).clauses;

describe('deadline calendar', () => {
  it('reads word + digit durations', () => {
    expect(durations('at least one hundred eighty (180) days before expiry').map((d) => [d.n, d.unit])).toEqual([[180, 'day']]);
    expect(durations('twelve (12) months and renews for successive twelve-month periods').map((d) => d.n)).toEqual([12, 12]);
    expect(durations('2% per day')).toEqual([]);
  });

  it('date maths clamps to month end', () => {
    expect(addPeriod('2027-01-31', { n: 1, unit: 'month' })).toBe('2027-02-28');
    expect(addPeriod('2030-01-01', { n: 180, unit: 'day' }, -1)).toBe('2029-07-05');
    expect(addPeriod('2028-02-29', { n: 1, unit: 'year' })).toBe('2029-02-28');
  });

  it('export sample: term end, renewal opt-out 180 days before, survivals, payment, cure, notice', () => {
    const d = extractDeadlines(load('export-distribution.txt'), '2027-01-01');
    const by = (k: string) => d.filter((x) => x.kind === k);
    expect(by('term-end')[0]).toMatchObject({ clauseId: '9.1', date: '2030-01-01' });
    expect(by('renewal-optout')[0]).toMatchObject({ clauseId: '9.1', date: '2029-07-05', period: { n: 180, unit: 'day' } });
    expect(by('payment')[0]).toMatchObject({ clauseId: '3.1', period: { n: 120, unit: 'day' }, date: undefined });
    expect(by('cure')[0]).toMatchObject({ clauseId: '9.3', period: { n: 90, unit: 'day' } });
    expect(by('notice').map((x) => x.clauseId)).toContain('9.2');
    const after = by('after-end');
    expect(after.map((x) => x.clauseId)).toEqual(expect.arrayContaining(['6.1', '11.1']));
    expect(after.find((x) => x.clauseId === '6.1')!.date).toBe('2033-01-01');
    // every item quotes a sentence that is verbatim in its clause
    const clauses = load('export-distribution.txt');
    for (const x of d) expect(clauses.find((c) => c.id === x.clauseId)!.text).toContain(x.quote);
    // dated first, in order
    const dated = d.filter((x) => x.date).map((x) => x.date!);
    expect(dated).toEqual([...dated].sort());
  });

  it('SaaS sample: 12-month term, 90-day non-renewal notice', () => {
    const d = extractDeadlines(load('saas-subscription.txt'), '2027-03-15');
    expect(d.find((x) => x.kind === 'term-end')).toMatchObject({ clauseId: '3.1', date: '2028-03-15' });
    expect(d.find((x) => x.kind === 'renewal-optout')).toMatchObject({ clauseId: '3.1', date: '2027-12-16' });
    expect(d.find((x) => x.kind === 'cure')).toMatchObject({ clauseId: '8.2' });
  });

  it('no term length: survivals stay undated instead of guessing', () => {
    const d = extractDeadlines(load('freelance-services.txt'), '2027-01-01');
    const nc = d.find((x) => x.clauseId === '5.1')!;
    expect(nc.kind).toBe('after-end');
    expect(nc.date).toBeUndefined();
    expect(d.find((x) => x.kind === 'payment')).toMatchObject({ clauseId: '2.2' });
  });

  it('bad start date falls back to today', () => {
    expect(extractDeadlines(load('saas-subscription.txt'), 'nope').find((x) => x.kind === 'term-end')!.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('.ics: valid calendar, one event per dated item, verbatim clause, reminder, folded lines', () => {
    const d = extractDeadlines(load('export-distribution.txt'), '2027-01-01');
    const ics = toIcs('Export, deal; v1', d, 'Not legal advice.', new Date('2026-12-06T10:00:00Z'));
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.trimEnd().endsWith('END:VCALENDAR')).toBe(true);
    expect((ics.match(/BEGIN:VEVENT/g) ?? []).length).toBe(d.filter((x) => x.date).length);
    expect(ics).toContain('DTSTART;VALUE=DATE:20290705');
    expect(ics).toContain('TRIGGER:-P30D');
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    const unfolded = ics.replace(/\r\n /g, '');
    expect(unfolded).toContain('X-WR-CALNAME:ClauseRadar: Export\\, deal\\; v1');
    expect(unfolded).toContain('renews automatically for successive three-year periods unless either party gives notice at least one hundred eighty (180) days before expiry.');
  });
});

describe('deadline calendar on real templates', () => {
  it('"during the term of the Agreement and for six months after" is a survival, not a 6-month term', () => {
    const d = extractDeadlines(prepare(readFileSync(new URL('../samples/library/common-paper-psa.txt', import.meta.url), 'utf8')).clauses, '2027-01-01');
    expect(d.find((x) => x.kind === 'term-end')).toBeUndefined();
    expect(d.find((x) => x.clauseId === '10.1')).toMatchObject({ kind: 'after-end', period: { n: 6, unit: 'month' } });
  });
});
