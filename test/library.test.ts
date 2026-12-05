import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyze } from '../src/engine/analyze';
import { score } from '../src/engine/score';

const read = (f: string) => readFileSync(new URL(`../samples/library/${f}`, import.meta.url), 'utf8');

describe('open-licence template library (Common Paper, CC BY 4.0)', () => {
  it('files match the hashes recorded in SOURCES.md', () => {
    const sources = read('SOURCES.md');
    expect(sources).toContain('CC BY 4.0');
    for (const f of ['common-paper-mutual-nda.txt', 'common-paper-psa.txt']) expect(sources).toContain(`\`${f}\`: \`${createHash('sha256').update(read(f)).digest('hex')}\``);
  });

  it('balanced standards score far below the one-sided fictional sample', async () => {
    const nda = await analyze(read('common-paper-mutual-nda.txt'), { youName: null, useAi: false });
    const psa = await analyze(read('common-paper-psa.txt'), { youName: 'Customer', useAi: false });
    expect(nda.clauses.filter((c) => c.id !== '0').length).toBe(11);
    expect(score(nda.findings).index).toBe(1);
    expect(score(psa.findings)).toMatchObject({ index: 40, red: 1, amber: 6 });
    expect(psa.parties.map((p) => p.name)).toEqual(['Provider', 'Customer']);
    // every finding quotes the template verbatim
    for (const f of psa.findings) expect(psa.clauses.find((c) => c.id === f.clauseId)!.text).toContain(f.quote);
  });

  it('wording is unchanged: no markup left, a known sentence is present verbatim', () => {
    const psa = read('common-paper-psa.txt');
    expect(psa).not.toMatch(/<span|\*\*|“|”/);
    expect(psa).toContain('The liability caps in Section 8.1 do not apply to any Unlimited Claims.');
  });
});
