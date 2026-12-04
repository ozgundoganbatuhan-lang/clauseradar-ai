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
