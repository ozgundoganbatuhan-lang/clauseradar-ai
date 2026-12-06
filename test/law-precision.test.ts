import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyze, prepare } from '../src/engine/analyze';
import { LAW, lawContext, lawFor } from '../src/engine/law';
import { RULES } from '../src/engine/rules';
import { reviewPoints } from '../src/engine/spot-eval';
import { taxNotes } from '../src/engine/tax';

/** Every (card -> reference) pair on a sample, as "§clause ruleId => instrument article". Offline engine, no AI. */
async function pairs(file: string, you: string | null): Promise<string[]> {
  const text = readFileSync(file, 'utf8');
  const { clauses } = prepare(text);
  const ctx = lawContext(clauses);
  const a = await analyze(text, { youName: you, useAi: false });
  const out = new Set<string>();
  const put = (cid: string, rid: string | undefined, quote: string, keys: (string | undefined)[]) => {
    for (const c of lawFor(keys, LAW, ctx, quote)) out.add(`§${cid} ${rid} => ${c.instrument} ${c.article}`);
  };
  for (const f of a.findings) put(f.clauseId, f.ruleId, f.quote, [f.ruleId]);
  for (const s of reviewPoints(clauses)) put(s.clauseId, s.ruleId, s.quote, [s.ruleId, s.cuad]);
  for (const t of taxNotes(clauses)) put(t.clauseId, t.ruleId, t.quote, [t.ruleId]);
  return [...out];
}
const has = (list: string[], re: RegExp) => list.some((p) => re.test(p));

describe('law references fit the card (R5 lawyer review, docs/legal/precision-review-2026-12-06.md)', () => {
  it('demo (German law, Supplier): correct references present', async () => {
    const p = await pairs('samples/export-distribution.txt', 'Supplier');
    for (const re of [
      /^§3\.1 payment-term => German Civil Code \(BGB\) § 271a\(1\)/,
      /^§3\.1 payment-term => Directive 2011\/7\/EU Art\. 3\(5\)/,
      /^§3\.2 late-interest => German Civil Code \(BGB\) § 288/,
      /^§3\.2 late-interest => Directive 2011\/7\/EU \(Late Payment Directive\) Art\. 7\(2\)/,
      /^§4\.2 ld-uncapped => German Commercial Code \(HGB\) § 348/,
      /^§7\.2 liability-cap-low => German Civil Code \(BGB\) § 276\(3\)/,
      /^§8\.1 ip-preexisting => Regulation \(EU\) 2017\/1001/,
      /^§12\.1 governing-law => Regulation \(EC\) No 593\/2008 \(Rome I\) Art\. 3\(1\)/,
    ]) expect(has(p, re), String(re)).toBe(true);
    expect(p.length).toBe(22);
  });
  it('demo: mis-mapped references are absent', async () => {
    const p = await pairs('samples/export-distribution.txt', 'Supplier');
    expect(has(p, /^§6\.1 non-compete => .*2022\/720/)).toBe(false); // VBER Art. 5 binds the buyer; here the Supplier is restricted
    expect(has(p, /^§6\.1 non-compete => .*86\/653/)).toBe(false);
    expect(has(p, /^§7\.1 /)).toBe(false); // no § 276(3), Data Act or PLD on an uncapped indemnity
    expect(has(p, /2024\/2853|2023\/2854|2019\/1150|Clayton/)).toBe(false);
    expect(has(p, /^§1\.1 exclusivity => .*Art\. 4\(b\)/)).toBe(false); // a plain exclusive appointment is not hardcore
    expect(has(p, /^§1\.2 .*(?:Art\. 3\(1\)\(b\)|Art\. 64)/)).toBe(false); // olive oil is not perishable; Art. 64 is the seller's remedy
    expect(has(p, /^§9\.2 .*(?:86\/653|Ingmar|89b)/)).toBe(false); // the Distributor itself terminates
    expect(has(p, /Art\. 6\(1\) and Art\. 7\(3\)|Rome I Art\. 4|Art\. 4\(1\) and Art\. 7\(1\)\(b\)|Arbitral Awards/)).toBe(false);
    expect(has(p, /^§2\.1 .*(?:Art\. 44|Art\. 138|Art\. 146)/)).toBe(false); // goods, DDP Hamburg
  });
  it('NDA: only trade-secret references', async () => {
    const p = await pairs('samples/library/common-paper-mutual-nda.txt', null);
    expect(p.sort()).toEqual([
      '§1 confidential-perpetual => Defend Trade Secrets Act, 18 U.S.C. § 1839(3)',
      '§1 confidential-perpetual => Directive (EU) 2016/943 (Trade Secrets) Art. 2(1)(c)',
    ]);
  });
  it('PSA (services, Customer): no goods, data, product-liability, platform or trade-mark law', async () => {
    const p = await pairs('samples/library/common-paper-psa.txt', 'Customer');
    expect(has(p, /2023\/2854|2024\/2853|2017\/1001|2019\/1150|UCC Article 2|CISG|International Sale of Goods|86\/653|Ingmar/)).toBe(false);
    expect(has(p, /^§8\.3 /)).toBe(false);
    expect(has(p, /^§2\.1 ip-assignment => Copyright Act, 17 U\.S\.C\. § 204\(a\)/)).toBe(true);
    expect(has(p, /^§12\.6 spot-anti-assignment => UCC Article 9 § 9-406\(d\)/)).toBe(true);
    expect(has(p, /^§4\.3 tax-indirect => Council Directive 2006\/112\/EC \(VAT Directive\) Art\. 44/)).toBe(true);
    expect(p.length).toBe(5);
  });
  it('CUAD (both parties in Texas): no CISG, no Clayton Act on a plain exclusive grant', async () => {
    const p = await pairs('samples/external/cuad-blackbox-distributor.txt', 'Distributor');
    expect(has(p, /CISG|Clayton|2-309|2-302|2-306\(1\)|9-406/)).toBe(false);
    expect(has(p, /^§1\.01 exclusivity => UCC Article 2 § 2-306\(2\)/)).toBe(true);
  });
});

describe('card texts agree with the cited law', () => {
  const hit = (id: string, s: string) => RULES.find((r) => r.id === id)!.test(s, { parties: [], you: null, other: null });
  it('§3.2 no longer says statutory interest "may be excluded"', () => {
    const t = hit('late-interest', 'No interest shall accrue on late payments by the Distributor.')!.explanation;
    expect(t).not.toMatch(/may (?:also )?be excluded/i);
    expect(t).toMatch(/BGB § 288\(6\)/);
  });
  it('§3.1 uses the Directive wording, not "presumptively unfair"', () => {
    const t = hit('payment-term', 'The Distributor shall pay each invoice within one hundred twenty (120) days of receipt of the invoice.')!.explanation;
    expect(t).not.toMatch(/presumptive/i);
    expect(t).toMatch(/expressly agreed and not grossly unfair/);
  });
  it('§4.2 says a merchant penalty cannot be reduced under German law', () => {
    expect(hit('ld-uncapped', 'If delivery is delayed for any reason, the Supplier shall pay liquidated damages of 2% of the order value per day of delay, without any cap.')!.explanation).toMatch(/HGB § 348/);
  });
  it('a carve-out of pre-existing materials is not an assignment of them (PSA §2.1)', () => {
    const s = 'Except for Pre-Existing Materials and Third-Party Materials, Provider assigns all right, title, and interest in the Deliverables (if any) to Customer at the Time of Assignment.';
    expect(hit('ip-preexisting', s)).toBeNull();
    expect(hit('ip-assignment', s)).not.toBeNull();
    expect(hit('ip-preexisting', 'The Contractor assigns to the Client all pre-existing tools, templates and know-how used in the work.')).not.toBeNull();
  });
});
