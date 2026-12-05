import { describe, expect, it } from 'vitest';
import { detectParties, normaliseText, segment, splitSentences } from '../src/engine/segment';

describe('segment', () => {
  it('splits numbered clauses and tracks section headings', () => {
    const text = 'PREAMBLE TEXT\n\n1. Payment\n1.1 The Buyer shall pay within 30 days.\n1.2 Late payments accrue interest.\n2. Law\n2.1 Governed by the laws of France.';
    const cs = segment(text);
    expect(cs.map((c) => c.id)).toEqual(['0', '1.1', '1.2', '2.1']);
    expect(cs[1].heading).toBe('Payment');
    expect(cs[3].heading).toBe('Law');
  });

  it('joins wrapped lines and ignores lines that merely start with a number', () => {
    const text = '1. Payment\n1.1 The Buyer shall pay each invoice within\n30 days of receipt.\n1.2 Next clause.';
    const cs = segment(text);
    expect(cs.map((c) => c.id)).toEqual(['1.1', '1.2']);
    expect(cs[0].text).toBe('The Buyer shall pay each invoice within 30 days of receipt.');
  });

  it('falls back to paragraphs for unnumbered documents', () => {
    const cs = segment('The parties agree to cooperate in good faith on all matters.\n\nThe Customer shall pay all invoices within ninety days.');
    expect(cs).toHaveLength(2);
    expect(cs[1].id).toBe('P2');
  });

  it('normalises curly quotes and non-breaking spaces', () => {
    expect(normaliseText('the “Supplier” shall')).toBe('the "Supplier" shall');
  });

  it('splits sentences without breaking on clause numbers', () => {
    expect(splitSentences('First sentence. Second one; Third (x) one.')).toEqual(['First sentence.', 'Second one;', 'Third (x) one.']);
  });
});

describe('detectParties', () => {
  it('finds defined-term parties and their side', () => {
    const ps = detectParties('between Acme Ltd. (the "Supplier") and Beta AG (the "Distributor"). The "Products" (the "Products")');
    expect(ps).toEqual([
      { name: 'Supplier', side: 'provider' },
      { name: 'Distributor', side: 'customer' },
    ]);
  });
  it('falls back to role words when no defined terms exist', () => {
    const ps = detectParties('The client shall pay the contractor on time.');
    expect(ps.map((p) => p.name).sort()).toEqual(['Client', 'Contractor']);
  });
});

describe('segment: long real-world blocks', () => {
  it('splits an over-long clause at paragraph breaks and keeps short clauses whole', () => {
    const para = (n: number) => `Paragraph ${n} says the parties shall cooperate. `.repeat(12).trim();
    const text = `1. Terms\n1.1 Short clause that stays whole.\n1.2 ${para(1)}\n\n${para(2)}\n\n${para(3)}\n\n${para(4)}\n\n${para(5)}\n\n${para(6)}\n1.3 Another short clause.`;
    const cs = segment(text);
    expect(cs.map((c) => c.id)).toEqual(['1.1', '1.2', '1.2-2', '1.2-3', '1.2-4', '1.2-5', '1.2-6', '1.3']);
    for (const c of cs) expect(text.slice(c.start, c.start + 20)).toBe(c.text.slice(0, 20));
  });
  it('splits a giant "preamble" (numbering not recognised) so its body is still analysed', () => {
    const body = Array.from({ length: 12 }, (_, i) => `Section text ${i} where the Distributor shall pay within ninety days and so on and so forth.`.repeat(3)).join('\n\n');
    const cs = segment(`AGREEMENT between A and B\n\n${body}\n\n1.1 First numbered clause.\n1.2 Second numbered clause.`);
    expect(cs[0].id).toBe('0');
    expect(cs.filter((c) => /^P\d+$/.test(c.id)).length).toBeGreaterThan(1);
  });
});
