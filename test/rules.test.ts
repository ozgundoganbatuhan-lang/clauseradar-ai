import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyze } from '../src/engine/analyze';
import { daysIn, makeContext, runRules } from '../src/engine/rules';
import type { Clause, Party } from '../src/engine/types';

const sample = (n: string) => readFileSync(`samples/${n}.txt`, 'utf8');
const ids = async (n: string, you: string | null) => (await analyze(sample(n), { youName: you, useAi: false })).findings;

const supplier: Party = { name: 'Supplier', side: 'provider' };
const distributor: Party = { name: 'Distributor', side: 'customer' };
const one = (text: string, you: Party | null = supplier) => {
  const clauses: Clause[] = [{ id: '1.1', heading: 'Test', text, start: 0 }];
  return runRules(clauses, makeContext([supplier, distributor], you));
};

describe('number parsing', () => {
  it('reads digits, parenthesised digits and words', () => {
    expect(daysIn('within one hundred twenty (120) days')).toEqual([120]);
    expect(daysIn('within 45 days and thirty days')).toEqual([45, 30]);
  });
});

describe('rule thresholds', () => {
  it('grades payment terms by length', () => {
    expect(one('The Distributor shall pay each invoice within 30 days.')[0].severity).toBe('green');
    expect(one('The Distributor shall pay each invoice within 45 days.')[0].severity).toBe('amber');
    expect(one('The Distributor shall pay each invoice within ninety (90) days.')[0].severity).toBe('red');
  });
  it('flags monthly interest above 1.5% as red', () => {
    const f = one('Late payments accrue interest at 2% per month.', distributor);
    expect(f[0]).toMatchObject({ ruleId: 'late-interest', severity: 'red' });
  });
  it('computes the days until a per-day penalty consumes the order', () => {
    const f = one('If delivery is delayed, the Supplier shall pay liquidated damages of 2% of the order value per day of delay, without any cap.');
    expect(f[0].ruleId).toBe('ld-uncapped');
    expect(f[0].explanation).toContain('~50 days');
  });
  it('returns nothing for a clean clause', () => {
    expect(one('The parties shall cooperate in good faith.')).toEqual([]);
  });
});

describe('perspective', () => {
  it('a one-sided penalty is red for the Supplier but in favour of the Distributor', () => {
    const text = 'If delivery is late, the Supplier shall pay a penalty of 2% per day.';
    expect(one(text, supplier)[0]).toMatchObject({ severity: 'red', favours: 'them' });
    expect(one(text, distributor)[0]).toMatchObject({ severity: 'green', favours: 'you' });
    expect(one(text, distributor)[0].suggestion).toBe('');
  });
  it('a liability cap hurts the counterparty of the capped party', () => {
    const text = "The Distributor's total liability under this Agreement shall not exceed EUR 1,000.";
    expect(one(text, supplier)[0]).toMatchObject({ ruleId: 'liability-cap-low', severity: 'red' });
    expect(one(text, distributor)[0]).toMatchObject({ favours: 'you' });
  });
});

describe('fictional samples (regression)', () => {
  it('export distribution, as Supplier', async () => {
    const f = await ids('export-distribution', 'Supplier');
    const rules = f.map((x) => x.ruleId);
    for (const r of ['ld-uncapped', 'fx-borne', 'payment-term', 'liability-uncapped', 'ip-preexisting', 'termination-convenience', 'auto-renew', 'unilateral-change', 'force-majeure-excluded'])
      expect(rules).toContain(r);
    expect(f.filter((x) => x.severity === 'red').length).toBeGreaterThanOrEqual(12);
    expect(f.find((x) => x.clauseId === '11.1')?.severity).toBe('green');
  });
  it('SaaS, as Customer', async () => {
    const f = await ids('saas-subscription', 'Customer');
    const rules = f.map((x) => x.ruleId);
    for (const r of ['data-any-purpose', 'data-deletion', 'liability-cap-low', 'unilateral-change', 'price-increase', 'auto-renew', 'late-interest', 'service-credits']) expect(rules).toContain(r);
  });
  it('freelance, as Contractor', async () => {
    const f = await ids('freelance-services', 'Contractor');
    const rules = f.map((x) => x.ruleId);
    for (const r of ['ip-preexisting', 'non-compete', 'unlimited-revisions', 'portfolio-ban', 'payment-term', 'liability-uncapped', 'termination-convenience']) expect(rules).toContain(r);
    expect(f.every((x) => x.verified && x.quote.length > 10)).toBe(true);
  });
  it('every rule quote is a verbatim substring of its clause', async () => {
    for (const n of ['export-distribution', 'saas-subscription', 'freelance-services']) {
      const a = await analyze(sample(n), { useAi: false });
      for (const f of a.findings) expect(a.clauses.find((c) => c.id === f.clauseId)!.text).toContain(f.quote);
    }
  });
});

describe('data-use negation', () => {
  const dataRule = (text: string) => one(text, distributor).filter((f) => f.ruleId === 'data-any-purpose');
  it('does not flag a clause that forbids AI training', () => {
    expect(dataRule('Customer retains sole ownership of all Customer Data. Provider shall NEVER use, retain, or process Customer Data to train, fine-tune, or evaluate any artificial intelligence or machine learning models.')).toHaveLength(0);
    expect(dataRule('Provider will not sell Customer Data.')).toHaveLength(0);
  });
  it('still flags permissive use and prohibitions with carve-outs', () => {
    expect(dataRule('Provider may use Customer Data for any purpose, including to train machine learning models.')).toHaveLength(1);
    expect(dataRule('Provider shall not use Customer Data to train models except in de-identified form.')).toHaveLength(1);
  });
});

/** Phrasings from real third-party contracts (CUAD style). Sentences are paraphrased, not copied from the test split. */
describe('real-world phrasings (added after the CUAD dev-split tuning)', () => {
  const rule = (text: string, id: string) => one(text, null).find((f) => f.ruleId === id);
  it('reads all-caps and "neither party" damages exclusions', () => {
    expect(rule('IN NO EVENT SHALL EITHER PARTY BE LIABLE FOR ANY INDIRECT, INCIDENTAL OR CONSEQUENTIAL DAMAGES, INCLUDING LOST PROFITS.', 'damages-exclusion')?.title).toMatch(/both sides/);
    expect(rule('In no event shall the Company be liable for consequential damages.', 'damages-exclusion')?.title).toBe('Company excludes lost profits and indirect losses');
  });
  it('finds liability caps written without a possessive', () => {
    expect(rule("Acme's aggregate liability shall be limited to the amount of fees actually received by Acme.", 'liability-cap')?.title).toBe("Acme's liability is capped");
    expect(rule("ACME'S AGGREGATE LIABILITY SHALL BE LIMITED TO THE AMOUNT OF FEES ACTUALLY RECEIVED BY ACME.", 'liability-cap')?.severity).toBe('amber');
    expect(rule('The weather shall not exceed thirty degrees.', 'liability-cap')).toBeUndefined();
  });
  it('treats "including without limitation" as a list, not as unlimited liability', () => {
    const f = rule('The Reseller shall indemnify the Company against any and all claims, including without limitation legal fees.', 'liability-uncapped');
    expect(f?.severity).toBe('amber');
    expect(rule('Each party shall indemnify the other against any and all third-party claims.', 'liability-uncapped')).toBeUndefined();
  });
  it('separates termination for convenience from termination for cause', () => {
    expect(rule('The Licensor reserves the right to terminate this Agreement upon written notice for any reason.', 'termination-convenience')).toBeDefined();
    expect(rule('This Agreement may be terminated at any time without cause by either party upon ninety (90) days written notice.', 'termination-convenience')?.title).toBe("Either side can walk away on 90 days' notice");
    expect(rule('The Company may terminate the engagement at any time for Cause on written notice.', 'termination-convenience')).toBeUndefined();
  });
  it('reads renewal wording beyond "renews automatically"', () => {
    expect(rule('This Agreement shall be renewed automatically for another five (5) years upon expiration.', 'auto-renew')?.severity).toBe('red');
    expect(rule('The Agreement will automatically renew for successive one-year terms unless terminated as provided herein.', 'auto-renew')?.severity).toBe('amber');
    expect(rule('The Agreement renews automatically unless either party gives notice at least six months before expiry.', 'auto-renew')?.title).toBe('Auto-renewal with 180-day opt-out window');
    expect(rule('The Reseller shall have the right to renew this Agreement for one additional year.', 'renewal-option')?.title).toBe('One side can extend the contract on its own');
    expect(rule('The term may be extended by mutual written agreement of both parties.', 'renewal-option')).toBeUndefined();
  });
  it('flags exclusivity, but not "non-exclusive" or exclusive jurisdiction', () => {
    expect(rule('The Company hereby grants Distributor the exclusive right to sell the Products in the Territory.', 'exclusivity')).toBeDefined();
    expect(rule('The Provider grants the Customer a non-exclusive licence to use the Service.', 'exclusivity')).toBeUndefined();
    expect(rule('The courts of Paris shall have exclusive jurisdiction.', 'exclusivity')).toBeUndefined();
  });
  it('flags IP assignment, no-challenge, change of control, minimums and MFN', () => {
    expect(rule('The Consultant hereby assigns to the Company all right, title and interest in the Inventions.', 'ip-assignment')).toBeDefined();
    expect(rule('Licensee shall not at any time contest or challenge the validity or ownership of the Marks.', 'no-challenge')).toBeDefined();
    expect(rule('The Licensor may terminate this Agreement upon a change of control of the Licensee.', 'change-of-control')?.severity).toBe('amber');
    expect(rule('The Distributor shall purchase a minimum annual quantity of 10,000 units.', 'minimum-commitment')).toBeDefined();
    expect(rule('The estimated annual purchase volume is EUR 480,000.', 'minimum-commitment')).toBeUndefined();
    expect(rule('Prices charged to the Buyer shall be no less favourable than those offered to any other customer.', 'most-favoured')).toBeDefined();
  });
  it('ignores short section titles', () => {
    expect(one('No Consequential Damages.', null)).toHaveLength(0);
    expect(one('Most Favoured Treatment.', null)).toHaveLength(0);
  });
});
