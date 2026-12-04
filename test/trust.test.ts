import { describe, expect, it } from 'vitest';
import type { AiResponse } from '../src/engine/ai-contract';
import { analyze, mergeAi, prepare } from '../src/engine/analyze';
import { detectLanguage, languageWarning } from '../src/engine/language';
import { detectPartyNames, redact, restore } from '../src/engine/redact';
import { locateQuote, numbersIn, quoteLongEnough, unsupportedNumbers } from '../src/engine/verify';
import type { Finding } from '../src/engine/types';

const text = `1. Payment
1.1 The Customer shall pay within ninety (90) days. Contact: ap@acme.example or +44 20 7946 0958.
1.2 The Provider may use Customer Data for any purpose.
2. Other
2.1 The Customer shall not hire the Provider's staff for 12 months after termination.`;

describe('quote firewall', () => {
  const { clauses } = prepare(text);
  it('finds exact quotes, tolerating case, whitespace and quote marks', () => {
    expect(locateQuote('the provider  may use “Customer Data” for any purpose', clauses)?.exact).toBe('The Provider may use Customer Data for any purpose');
  });
  it('re-anchors a quote cited under the wrong clause', () => {
    expect(locateQuote("shall not hire the Provider's staff", clauses, '1.1')?.clauseId).toBe('2.1');
  });
  it('rejects paraphrases and tiny quotes', () => {
    expect(locateQuote('The Customer must pay in three months', clauses)).toBeNull();
    expect(locateQuote('pay', clauses)).toBeNull();
  });
  it('needs at least 25 characters AND at least 4 words', () => {
    // 21 characters, 4 words, really in clause 1.1: too short to be specific
    expect(locateQuote('shall pay within ninety', clauses)).toBeNull();
    expect(quoteLongEnough('shall pay within ninety')).toBe(false);
    // 30+ characters but only 3 words
    expect(quoteLongEnough('indemnification notwithstanding irrevocably')).toBe(false);
    // 25+ characters and 4+ words, really in the contract: accepted
    expect(quoteLongEnough('The Customer shall pay within ninety')).toBe(true);
    expect(locateQuote('The Customer shall pay within ninety', clauses)?.clauseId).toBe('1.1');
  });
});

describe('redaction', () => {
  it('replaces identifiers with stable placeholders and restores them', () => {
    const r = redact('Mail ap@acme.example, call +44 20 7946 0958, IBAN GB82 WEST 1234 5698 7654 32, again ap@acme.example');
    expect(r.text).not.toMatch(/acme\.example|7946|WEST/);
    expect(r.text.match(/\[EMAIL_1\]/g)).toHaveLength(2);
    expect(r.count).toBe(4);
    expect(restore(r.text, r.map)).toContain('GB82 WEST 1234 5698 7654 32');
  });
  it('replaces local phone formats (Turkish 0xxx, US (xxx) xxx-xxxx) without touching amounts or dates', () => {
    const src = 'Call 0532 123 45 67 or 0 (212) 555 12 34 or 0212-555-1234; US office (212) 555-0147, 415-555-0199, 415.555.0100. Fee EUR 480,000 due 2026-12-04 within 120 days, 2% per day, order 100200300.';
    const r = redact(src);
    for (const phone of ['0532 123 45 67', '0 (212) 555 12 34', '0212-555-1234', '(212) 555-0147', '415-555-0199', '415.555.0100']) expect(r.text).not.toContain(phone);
    expect(r.count).toBe(6);
    expect(r.text).toContain('EUR 480,000 due 2026-12-04 within 120 days, 2% per day, order 100200300');
    expect(restore(r.text, r.map)).toBe(src);
  });
});

describe('party-name masking', () => {
  const contract = `This Exclusive Distribution Agreement is made between Halcyon Olive Works Ltd. (the "Supplier") and Nordwind Retail Group AG (the "Distributor").
1. Supply
1.1 Halcyon Olive Works Ltd. shall deliver to Nordwind Retail Group AG within 30 days, and Halcyon Olive Works bears all freight costs.
1.2 The individual designer named below (the "Contractor") is not a party. Sales are limited to the European Union (the "Territory").`;
  const names = detectPartyNames(contract);
  it('finds the legal names in front of the defined terms, and nothing when there is no name', () => {
    expect(names).toEqual([
      { role: 'Supplier', name: 'Halcyon Olive Works Ltd.' },
      { role: 'Distributor', name: 'Nordwind Retail Group AG' },
    ]);
  });
  it('replaces full and suffix-less names with [PARTY_x] and restores them exactly', () => {
    const r = redact(contract, {}, names);
    expect(r.text).not.toMatch(/Halcyon|Nordwind/);
    expect(r.text).toContain('[PARTY_A] (the "Supplier") and [PARTY_B] (the "Distributor")');
    expect(r.text).toContain('[PARTY_A_SHORT] bears all freight costs');
    expect(r.text).toContain('European Union (the "Territory")'); // a defined term that is not a party stays
    expect(restore(r.text, r.map)).toBe(contract);
  });
  it('a quote the AI returns with placeholders still verifies after restoring', () => {
    const { clauses } = prepare(contract);
    const map: Record<string, string> = {};
    for (const c of clauses) redact(c.text, map, names);
    const aiQuote = '[PARTY_A] shall deliver to [PARTY_B] within 30 days';
    expect(locateQuote(aiQuote, clauses)).toBeNull(); // placeholders are not in the contract...
    expect(locateQuote(restore(aiQuote, map), clauses)?.exact).toBe('Halcyon Olive Works Ltd. shall deliver to Nordwind Retail Group AG within 30 days'); // ...the restored quote is
  });
  it('analyze() sends no party name to the AI and keeps a finding quoted with placeholders', async () => {
    let sent = '';
    const a = await analyze(contract, {
      youName: 'Supplier',
      useAi: true,
      callAi: async (req) => {
        sent = JSON.stringify(req);
        return { model: 'm', summary: 's', negotiationEmail: 'e', findings: [
          { ref: '', clauseId: '1.1', category: 'Other', severity: 'amber', favours: 'them', title: 'Freight on supplier', quote: '[PARTY_A_SHORT] bears all freight costs', explanation: 'x', counterProposal: '', confidence: 0.7 },
        ] };
      },
    });
    expect(sent).not.toMatch(/Halcyon|Nordwind/);
    expect(sent).toContain('[PARTY_A]');
    expect(a.meta.partiesMasked).toBe(2);
    expect(a.meta.aiRejected).toHaveLength(0);
    expect(a.findings.find((f) => f.title === 'Freight on supplier')?.quote).toBe('Halcyon Olive Works bears all freight costs');
  });
});

describe('explanation check for rule findings', () => {
  it('extracts numbers and skips clause references', () => {
    expect(numbersIn('Clause 4.2: 2% per day on EUR 480,000, i.e. 1,5 points; see section 7.')).toEqual([2, 480000, 1.5]);
  });
  it('lists numbers that are in neither the clause nor the rule explanation', () => {
    const clause = 'The Supplier shall pay liquidated damages of 2% of the order value per day of delay, without any cap.';
    const rule = 'At 2% per day the penalty reaches 100% of the order value after ~50 days.';
    expect(unsupportedNumbers('2% a day eats the whole order in about 50 days.', clause, rule, '4.2')).toEqual([]);
    expect(unsupportedNumbers('At 3% per day you lose EUR 90,000 within a month.', clause, rule, '4.2')).toEqual([3, 90000]);
  });
});

describe('language guard', () => {
  it('accepts English and warns on other languages instead of returning a silent empty result', () => {
    expect(detectLanguage(text + ' The parties agree that this Agreement shall be governed by the laws of England and any dispute shall be settled by the courts of London. Each party shall keep the terms of this Agreement confidential for the term of the Agreement and for two years after it ends.').english).toBe(true);
    const tr = 'İşbu sözleşme taraflar arasında imzalanmıştır. Satıcı, ürünleri otuz gün içinde teslim etmeyi kabul eder ve gecikme halinde her gün için yüzde iki ceza öder. Alıcı, faturayı yüz yirmi gün içinde öder. Bu sözleşme Türk hukukuna tabidir ve İzmir mahkemeleri yetkilidir. Taraflar bu sözleşmenin her maddesini okuduklarını ve kabul ettiklerini beyan eder. Satıcı tarafından yapılan teslimat ile ilgili tüm masraflar satıcı tarafından karşılanır.';
    const g = detectLanguage(tr);
    expect(g).toMatchObject({ english: false, code: 'tr', name: 'Turkish' });
    expect(languageWarning(g)).toMatch(/Turkish, not English/);
    expect(detectLanguage('Dieser Vertrag wird zwischen dem Lieferanten und dem Käufer geschlossen. Der Lieferant liefert die Ware innerhalb von dreißig Tagen und haftet für jeden Verzug. Der Käufer zahlt die Rechnung innerhalb von neunzig Tagen nach Erhalt der Ware. Für diesen Vertrag gilt deutsches Recht und der Gerichtsstand ist Hamburg. Änderungen bedürfen der Schriftform und werden nicht ohne Zustimmung der anderen Partei wirksam.').code).toBe('de');
    expect(detectLanguage('يلتزم المورد بتسليم البضائع خلال ثلاثين يوما من تاريخ الطلب ويدفع المشتري الثمن خلال تسعين يوما').english).toBe(false);
  });
  it('analyze() carries the warning in meta', async () => {
    const a = await analyze('Bu sözleşme taraflar arasında imzalanmıştır ve her iki taraf için bağlayıcıdır. Satıcı ürünleri otuz gün içinde teslim eder. Alıcı bedeli doksan gün içinde öder ve gecikme halinde faiz işler. Taraflar bu sözleşme ile ilgili her türlü uyuşmazlık için İzmir mahkemelerinin yetkili olduğunu kabul eder. İşbu sözleşme iki nüsha olarak düzenlenmiştir ve imza tarihinde yürürlüğe girer.', { useAi: false });
    expect(a.meta.languageWarning).toMatch(/does not mean the contract is safe/);
    expect((await analyze(text, { useAi: false })).meta.languageWarning).toBeUndefined();
  });
});

describe('guard demo', () => {
  it('pushes one fabricated claim through the real quote check and reports the rejection', async () => {
    const a = await analyze(text, { useAi: false, guardDemo: true });
    expect(a.meta.guardDemo).toMatchObject({ rejected: true, reason: 'quote not found in the contract' });
    expect(a.findings.some((f) => f.source === 'ai')).toBe(false);
    expect((await analyze(text, { useAi: false })).meta.guardDemo).toBeUndefined();
  });
});

describe('mergeAi', () => {
  const { clauses } = prepare(text);
  const base: Finding[] = [
    { id: 'f1', ruleId: 'payment-term', source: 'rule', clauseId: '1.1', category: 'Payment', severity: 'red', title: 'Long payment term', quote: 'The Customer shall pay within ninety (90) days.', explanation: 'rule text', suggestion: 'rule suggestion', confidence: 0.9, verified: true, favours: 'them' },
    { id: 'f2', ruleId: 'data-use', source: 'rule', clauseId: '1.2', category: 'Data & Privacy', severity: 'amber', title: 'Data use', quote: 'The Provider may use Customer Data for any purpose.', explanation: 'rule text about data', suggestion: '', confidence: 0.8, verified: true, favours: 'them' },
  ];
  const ai: AiResponse = {
    model: 'claude-haiku-5-5',
    summary: 's',
    negotiationEmail: 'e',
    findings: [
      { ref: 'f1', clauseId: '1.1', category: 'Payment', severity: 'green', favours: 'neutral', title: 'x', quote: '', explanation: 'AI explanation for [EMAIL_1]', counterProposal: 'Pay in 30 days.', confidence: 0.7 },
      { ref: 'f2', clauseId: '1.2', category: 'Data & Privacy', severity: 'amber', favours: 'them', title: 'y', quote: '', explanation: 'Your data can be kept for 36 months and a breach costs EUR 50,000.', counterProposal: 'Limit to 6 months.', confidence: 0.7 },
      { ref: '', clauseId: '2.1', category: 'Exclusivity', severity: 'amber', favours: 'them', title: 'No-hire clause', quote: "The Customer shall not hire the Provider's staff for 12 months after termination", explanation: 'e', counterProposal: 'c', confidence: 0.6 },
      { ref: '', clauseId: '1.2', category: 'Liability', severity: 'red', favours: 'them', title: 'Ghost', quote: 'The Provider is not liable for anything at all, ever.', explanation: 'e', counterProposal: 'c', confidence: 0.9 },
    ],
  };
  const out = mergeAi(base, ai, clauses, { '[EMAIL_1]': 'ap@acme.example' });

  it('refines rule findings but never lets AI downgrade their severity', () => {
    const f1 = out.findings.find((f) => f.id === 'f1')!;
    expect(f1).toMatchObject({ source: 'rule+ai', severity: 'red', suggestion: 'Pay in 30 days.' });
    expect(f1.explanation).toBe('AI explanation for ap@acme.example');
  });
  it('keeps the rule explanation when the AI explanation contains numbers that are not in the clause', () => {
    const f2 = out.findings.find((f) => f.id === 'f2')!;
    expect(f2.explanation).toBe('rule text about data');
    expect(f2.suggestion).toBe('Limit to 6 months.');
    expect(out.explanationsKept).toBe(1);
    expect(out.reverted).toEqual([{ title: 'Data use', clauseId: '1.2', numbers: [36, 50000] }]);
  });
  it('adds verified new findings with the verbatim original quote', () => {
    const nf = out.findings.find((f) => f.title === 'No-hire clause')!;
    expect(nf).toMatchObject({ source: 'ai', clauseId: '2.1', verified: true });
  });
  it('discards findings whose quote is not in the contract', () => {
    expect(out.rejected.map((r) => r.title)).toEqual(['Ghost']);
    expect(out.rejected[0].reason).toBe('not-found');
    expect(out.verified).toBe(3);
  });
});

describe('analyze orchestration', () => {
  it('sends only redacted text and falls back offline when AI fails', async () => {
    let sent = '';
    const a = await analyze(text, {
      youName: 'Customer',
      useAi: true,
      callAi: async (req) => {
        sent = JSON.stringify(req);
        throw new Error('AI unreachable');
      },
    });
    expect(sent).not.toContain('ap@acme.example');
    expect(sent).toContain('[EMAIL_1]');
    expect(a.meta.mode).toBe('offline');
    expect(a.meta.offlineReason).toBe('AI unreachable');
    expect(a.findings.length).toBeGreaterThan(0);
    expect(a.negotiationEmail).toContain('Clause');
  });
  it('makes no AI call when AI is switched off', async () => {
    let called = false;
    await analyze(text, { useAi: false, callAi: async () => ((called = true), {} as AiResponse) });
    expect(called).toBe(false);
  });
});
