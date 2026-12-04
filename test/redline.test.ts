import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { buildRedline, diffReplacement, diffWords, redlineDocumentXml, redlineDocx, redlineHtml } from '../src/engine/redline';
import type { Clause, Finding } from '../src/engine/types';

const rebuild = (ops: { kind: string; text: string }[], side: 'a' | 'b') => ops.filter((o) => o.kind === 'eq' || o.kind === (side === 'a' ? 'del' : 'ins')).map((o) => o.text).join('');

describe('diff', () => {
  it('word diff reconstructs both sides', () => {
    const a = 'The Buyer shall pay within 120 days of receipt.';
    const b = 'The Buyer shall pay within 30 days of the invoice date.';
    const ops = diffWords(a, b);
    expect(rebuild(ops, 'a')).toBe(a);
    expect(rebuild(ops, 'b')).toBe(b);
  });
  it('dissimilar rewrites become one clean strike-and-replace', () => {
    const ops = diffReplacement('No interest shall accrue.', 'Late payments accrue statutory interest from the due date.');
    expect(ops.map((o) => o.kind)).toEqual(['del', 'ins']);
  });
});

describe('buildRedline', () => {
  const clause: Clause = { id: '3.1', heading: 'Pay', text: 'Intro sentence. The Buyer shall pay within 120 days. Outro <b>.', start: 0 };
  const f: Finding = { id: 'f1', source: 'rule', clauseId: '3.1', category: 'Payment', severity: 'red', title: 'Long term', quote: 'The Buyer shall pay within 120 days.', explanation: '', suggestion: 'The Buyer shall pay within 30 days.', confidence: 1, verified: true, favours: 'them' };
  it('applies accepted counter-proposals only', () => {
    expect(buildRedline([clause], [f])[0].revised).toBe('Intro sentence. The Buyer shall pay within 30 days. Outro <b>.');
    expect(buildRedline([clause], [f], new Set())).toEqual([]);
  });
  it('escapes HTML in the downloadable redline', () => {
    const html = redlineHtml('T', buildRedline([clause], [f]), 'Not legal advice.');
    expect(html).toContain('&lt;b&gt;');
    expect(html).toContain('<del>120</del>');
    expect(html).toContain('Not legal advice.');
  });
});

describe('docx tracked changes', () => {
  const clause: Clause = { id: '3.1', heading: 'Payment <Terms>', text: 'The Buyer shall pay within 120 days of receipt.', start: 0 };
  const finding = { id: 'f1', source: 'rule', clauseId: '3.1', category: 'Payment', severity: 'red', title: 'Long payment term', quote: 'The Buyer shall pay within 120 days of receipt.', explanation: '', suggestion: 'The Buyer shall pay within 30 days of receipt.', confidence: 0.9, verified: true, favours: 'them' } as Finding;
  const items = buildRedline([clause], [finding], new Set(['f1']));
  it('writes deletions as w:del/w:delText and insertions as w:ins, with escaped text', () => {
    const x = redlineDocumentXml('T & Co', items, 'Not legal advice.', '2026-12-04T00:00:00Z');
    expect(x).toMatch(/<w:del w:id="\d+" w:author="ClauseRadar" w:date="2026-12-04T00:00:00Z"><w:r><w:delText xml:space="preserve">120<\/w:delText>/);
    expect(x).toMatch(/<w:ins w:id="\d+" [^>]*><w:r><w:t xml:space="preserve">30<\/w:t>/);
    expect(x).toContain('T &amp; Co');
    expect(x).toContain('Payment &lt;Terms&gt;');
    const ids = [...x.matchAll(/w:id="(\d+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('packs a valid .docx (zip with content types, rels and document.xml)', async () => {
    const blob = await redlineDocx('T', items, 'Not legal advice.');
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    expect(Object.keys(zip.files).sort()).toEqual(['[Content_Types].xml', '_rels/', '_rels/.rels', 'word/', 'word/document.xml'].sort());
    expect(await zip.file('word/document.xml')!.async('string')).toContain('<w:delText');
  });
});
