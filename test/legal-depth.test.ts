import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { prepare } from '../src/engine/analyze';
import { analyze } from '../src/engine/analyze';
import { coverage } from '../src/engine/coverage';
import { LAW, lawContext, lawFor, patternOnly, usable } from '../src/engine/law';
import { DROPPED, LOW_CONFIDENCE, reviewPoints, scoreLine, SPOT_TEST } from '../src/engine/spot-eval';
import { spot, SPOT_RULES } from '../src/engine/spotter';
import { taxNotes } from '../src/engine/tax';
import type { Clause } from '../src/engine/types';

const one = (text: string): Clause[] => [{ id: '1.1', heading: 'Test', text, start: 0 }];
const cats = (text: string) => spot(one(text)).map((s) => s.cuad);

describe('clause spotter', () => {
  it('finds the common clause types', () => {
    expect(cats('Neither party may assign this Agreement without the prior written consent of the other party.')).toContain('Anti-Assignment');
    expect(cats('Licensor hereby grants to Licensee a non-exclusive, non-transferable license to use the Software.')).toContain('License Grant');
    expect(cats('Customer may audit the books and records of Supplier once per year on thirty (30) days notice.')).toContain('Audit Rights');
    expect(cats('Supplier shall maintain general liability insurance of at least $1,000,000 per occurrence.')).toContain('Insurance');
    expect(cats('Supplier warrants that the Products will be free from defects for a period of twelve (12) months from delivery.')).toContain('Warranty Duration');
    expect(cats('Neither party shall solicit or hire any employee of the other party during the term and for one year thereafter.')).toContain('No-Solicit Of Employees');
    expect(cats('Licensee shall have a right of first refusal on any sale of the Product line.')).toContain('Rofr/Rofo/Rofn');
    expect(cats('Inventions made jointly shall be jointly owned by the parties.')).toContain('Joint Ip Ownership');
    expect(cats('Vendor shall deposit the source code with an escrow agent.')).toContain('Source Code Escrow');
    expect(cats('Neither party shall make any statement that disparages the other party.')).toContain('Non-Disparagement');
  });
  it('labels the license scope in the title', () => {
    expect(spot(one('Licensor hereby grants to Licensee an exclusive, royalty-free license to use the Brand.'))[0].title).toBe('Licence granted (exclusive, royalty-free)');
  });
  it('ignores negated grants, definitions and "no third-party beneficiaries"', () => {
    expect(cats('Nothing in this Agreement shall be construed to grant any license to the Licensee Content.')).not.toContain('License Grant');
    expect(cats('"Licensed Product" means any product that is licensed under the Patent License.')).not.toContain('License Grant');
    expect(cats('There are no third party beneficiaries of this Agreement.')).toEqual([]);
    expect(cats('The parties shall cooperate in good faith.')).toEqual([]);
  });
  it('drops categories that failed the held-out test and labels weak ones', () => {
    expect(DROPPED.has('Volume Restriction') && DROPPED.has('Third Party Beneficiary')).toBe(true);
    expect(reviewPoints(one('The total number of units shall not exceed 500 units per month.')).map((s) => s.cuad)).not.toContain('Volume Restriction');
    expect(LOW_CONFIDENCE.has('Post-Termination Services')).toBe(true);
    expect(LOW_CONFIDENCE.has('Anti-Assignment')).toBe(false);
    expect(scoreLine('Anti-Assignment')).toMatch(/recall 74% · precision 87%/);
    expect(scoreLine('Joint Ip Ownership')).toMatch(/too few to measure/);
    for (const r of SPOT_RULES) expect(SPOT_TEST[r.cuad], r.cuad).toBeDefined();
  });
  it('never changes the risk findings of the demo contract', async () => {
    const a = await analyze(readFileSync('samples/export-distribution.txt', 'utf8'), { youName: 'Supplier', useAi: false });
    expect(a.findings.every((f) => !f.ruleId?.startsWith('spot-') && !f.ruleId?.startsWith('tax-'))).toBe(true);
  });
});

describe('tax checks (experimental, synthetic tests only)', () => {
  const rules = (text: string) => taxNotes([{ id: '4.1', heading: 'Fees', text, start: 0 }]).map((t) => t.ruleId);
  it('withholding with and without gross-up', () => {
    expect(rules('Customer may deduct any withholding tax required by law from payments to Supplier.')).toContain('tax-withholding');
    expect(rules('If any withholding tax applies, Customer shall pay such additional amounts as are necessary so that Supplier receives the full amount.')).toContain('tax-withholding-grossup');
  });
  it('VAT allocation and tax indemnity', () => {
    expect(rules('All Fees are subject to VAT, which the Customer shall pay.')).toContain('tax-indirect');
    expect(rules('Customer shall indemnify Supplier against any taxes, penalties and interest arising from the Services.')).toContain('tax-indemnity');
  });
  it('price basis: missing, stated, conflicting', () => {
    expect(rules('The fee is EUR 12,000 per year.')).toContain('tax-price-basis');
    expect(rules('The fee is EUR 12,000 per year, exclusive of VAT.')).not.toContain('tax-price-basis');
    const both = taxNotes([
      { id: '4.1', heading: 'Fees', text: 'The fee is EUR 12,000 per year, inclusive of VAT.', start: 0 },
      { id: '4.2', heading: 'Fees', text: 'All amounts are exclusive of taxes.', start: 60 },
    ]);
    expect(both.map((t) => t.ruleId)).toContain('tax-price-basis-conflict');
  });
  it('is quiet on a contract without tax or price wording', () => {
    expect(rules('The parties shall cooperate in good faith.')).toEqual([]);
  });
});

describe('relevant law (plumbing; fixture only, no real citations here)', () => {
  const FIXTURE = [
    { rule_or_topic: 'late-interest', instrument: 'Fixture Act', article: 'Art. 1', why: 'x', scope: 'test only', url: 'https://example.org/a', verified_on: '2026-01-01', confidence: 'high' },
    { rule_or_topic: 'late-interest', instrument: 'Weak Act', article: 'Art. 2', why: 'x', scope: 'test only', url: 'https://example.org/b', verified_on: '2026-01-01', confidence: 'low' },
    { rule_or_topic: 'assignment-novation', instrument: 'Medium Act', article: 'Art. 3', why: 'x', scope: 'test only', url: 'https://example.org/c', verified_on: '2026-01-01', confidence: 'medium' },
    { rule_or_topic: 'payment-term', instrument: 'No Link Act', article: 'Art. 4', why: 'x', scope: 'test only', url: 'javascript:alert(1)', verified_on: '2026-01-01', confidence: 'high' },
  ];
  const list = usable(FIXTURE);
  it('keeps only high/medium entries with an https link, minus drafts / not-in-force / B2C notes', () => {
    expect(list.map((c) => c.instrument)).toEqual(['Fixture Act', 'Medium Act']);
    const bad = usable([
      { ...FIXTURE[0], instrument: 'Some Rule - NOT IN FORCE' },
      { ...FIXTURE[0], instrument: 'Proposal for a Regulation on late payment' },
      { ...FIXTURE[0], rule_or_topic: 'scope-note-b2c' },
      { ...FIXTURE[0], instrument: 'Council Directive 93/13/EEC' },
    ]);
    expect(bad).toEqual([]);
    expect(usable({ citations: FIXTURE })).toHaveLength(2);
    expect(usable(null)).toEqual([]);
  });
  it('routes by rule id and by alias', () => {
    expect(lawFor(['late-interest'], list).map((c) => c.instrument)).toEqual(['Fixture Act']);
    expect(lawFor(['spot-anti-assignment'], list).map((c) => c.instrument)).toEqual(['Medium Act']);
    expect(lawFor(['payment-term'], list)).toEqual([]);
  });
  it('filters by the contract\'s governing law', () => {
    const j = [
      { ...FIXTURE[0], jurisdiction: 'EU', instrument: 'EU Act' },
      { ...FIXTURE[0], jurisdiction: 'DE', instrument: 'DE Act' },
      { ...FIXTURE[0], jurisdiction: 'UK', instrument: 'UK Act' },
      { ...FIXTURE[0], jurisdiction: 'US-NY', instrument: 'NY Act' },
      { ...FIXTURE[0], jurisdiction: 'INTL', instrument: 'CISG' },
    ];
    // An international sale of goods, so the CISG fixture can apply; the CISG never shows on services or domestic deals.
    const names = (text: string) => lawFor(['late-interest'], j, lawContext([{ text: `${text} Goods ship under Incoterms 2020.` }])).map((c) => c.instrument).sort();
    expect(names('This Agreement is governed by the laws of Germany, and the courts of Hamburg have jurisdiction.')).toEqual(['CISG', 'DE Act', 'EU Act']);
    expect(names('This Agreement is governed by the laws of England and Wales.')).toEqual(['UK Act']);
    expect(lawContext([{ text: 'This Agreement is governed by the laws of England and Wales.' }]).notes[0]).toMatch(/not a party to the CISG.*UCTA s\. 26/);
    expect(names('This Agreement is governed by the laws of the State of New York.')).toEqual(['CISG', 'NY Act']);
    expect(names('No law clause here.')).toEqual(['CISG', 'EU Act']);
    expect(lawContext([{ text: 'No law clause here.' }]).notes[0]).toMatch(/depends on the governing law/);
    expect(lawFor(['late-interest'], j, lawContext([{ text: 'Services agreement. No law clause here.' }])).map((c) => c.instrument)).toEqual(['EU Act']);
    expect(names('Governed by the laws of Germany. The United Nations Convention on Contracts for the International Sale of Goods shall not apply.')).toEqual(['DE Act', 'EU Act']);
  });
  it('marks contract patterns with no statute (from the legal review list)', () => {
    expect(patternOnly(['fx-borne'])).toBe(true);
    expect(patternOnly(['tax-withholding-grossup'])).toBe(true);
    expect(patternOnly(['late-interest'])).toBe(false);
  });
  it('the bundled data contains only high/medium https entries', () => {
    expect(LAW.every((c) => /^(high|medium)$/i.test(c.confidence) && c.url.startsWith('https://'))).toBe(true);
  });
});

describe('coverage map', () => {
  it('lists checked topics and blind spots, with mentions', async () => {
    const text = readFileSync('samples/library/common-paper-psa.txt', 'utf8');
    const { clauses } = prepare(text);
    const a = await analyze(text, { youName: null, useAi: false });
    const map = coverage(clauses, a.findings, reviewPoints(clauses), taxNotes(clauses));
    expect(map.checked.length).toBe(18 + 11 + 4);
    expect(map.notChecked.find((b) => b.topic.startsWith('Indemnities'))!.mentionedIn.length).toBeGreaterThan(0);
    expect(map.notChecked[0].topic).toMatch(/governing law treats/);
    expect(map.checked.find((c) => c.topic === 'VAT / sales tax allocation')!.hits.length).toBeGreaterThan(0);
  });
});
