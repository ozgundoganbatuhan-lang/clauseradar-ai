import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyze } from '../src/engine/analyze';
import { score } from '../src/engine/score';
import { decodeShare, encodeShare, SHARE_MAX, SHARE_PREFIX } from '../src/engine/share';

const text = readFileSync(new URL('../samples/export-distribution.txt', import.meta.url), 'utf8');

describe('shareable report link (URL fragment)', () => {
  it('round-trips the whole report and stays well under the size limit', async () => {
    const a = await analyze(text, { youName: 'Supplier', useAi: false });
    const { fragment, size, tooBig } = await encodeShare({ name: 'Export distribution deal', sample: true }, text, a);
    expect(fragment.startsWith(SHARE_PREFIX)).toBe(true);
    expect(fragment).toMatch(/^#r=[A-Za-z0-9_-]+$/);
    expect(tooBig).toBe(false);
    expect(size).toBeLessThan(SHARE_MAX / 3);
    const back = (await decodeShare(fragment))!;
    expect(back.doc).toMatchObject({ name: 'Export distribution deal', sample: true, shared: true });
    expect(back.analysis.you?.name).toBe('Supplier');
    expect(back.analysis.findings.length).toBe(a.findings.length);
    expect(back.quotesFound).toBe(a.findings.length);
    expect(score(back.analysis.findings).index).toBe(score(a.findings).index);
    expect(back.analysis.findings.map((f) => f.title)).toEqual(a.findings.map((f) => f.title));
    expect(back.analysis.negotiationEmail).toBe(a.negotiationEmail);
    expect(back.analysis.clauses.length).toBe(a.clauses.length);
  });

  it('rejects garbage, wrong prefixes and oversize fragments', async () => {
    expect(await decodeShare('#x=abc')).toBeNull();
    expect(await decodeShare('#r=!!!not-base64')).toBeNull();
    expect(await decodeShare('#r=' + 'A'.repeat(SHARE_MAX * 2 + 10))).toBeNull();
  });

  it('a tampered quote is marked unverified instead of trusted', async () => {
    const a = await analyze(text, { youName: 'Supplier', useAi: false });
    a.findings[0] = { ...a.findings[0], quote: 'The Supplier waives all rights to payment.' };
    const back = (await decodeShare((await encodeShare({ name: 'x' }, text, a)).fragment))!;
    expect(back.quotesFound).toBe(a.findings.length - 1);
    expect(back.analysis.findings[0].verified).toBe(false);
  });

  it('drops findings that point at clauses not in the text, and unknown categories become Other', async () => {
    const a = await analyze(text, { youName: 'Supplier', useAi: false });
    a.findings.push({ ...a.findings[0], clauseId: '99.9' });
    a.findings[1] = { ...a.findings[1], category: 'Bogus' as never };
    const back = (await decodeShare((await encodeShare({ name: 'x' }, text, a)).fragment))!;
    expect(back.analysis.findings.length).toBe(a.findings.length - 1);
    expect(back.analysis.findings[1].category).toBe('Other');
  });
});
