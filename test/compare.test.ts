import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import type { CompareAiRequest } from '../src/engine/ai-contract';
import { alignClauses, applyExplanations, buildExplainRequest, changeRef, compareEmail, compareVersions, comparisonRedline, diffClause, explainChanges, riskDeltas, sideBySide, similarity, verdictLabel } from '../src/engine/compare';
import { redlineDocumentXml, redlineDocx } from '../src/engine/redline';
import { makeContext, runRules } from '../src/engine/rules';
import { detectParties, segment } from '../src/engine/segment';
import type { Clause } from '../src/engine/types';
import { handleAnalyze, validateCompare } from '../server/analyze';

const clause = (id: string, text: string, heading = 'H'): Clause => ({ id, heading, text, start: 0 });
const V1 = readFileSync('samples/export-distribution.txt', 'utf8');
const V2 = readFileSync('samples/export-distribution-v2.txt', 'utf8');

describe('alignClauses', () => {
  it('pairs clauses by number and heading', () => {
    const a = [clause('1.1', 'The Supplier shall deliver the goods to the port of Hamburg.'), clause('1.2', 'The Buyer shall pay each invoice within thirty days.')];
    const b = [clause('1.1', 'The Supplier shall deliver the goods to the port of Rotterdam.'), clause('1.2', 'The Buyer shall pay each invoice within thirty days.')];
    const pairs = alignClauses(a, b);
    expect(pairs.map((p) => [p.before?.id, p.after?.id, p.match])).toEqual([['1.1', '1.1', 'number'], ['1.2', '1.2', 'number']]);
    expect(pairs[1].similarity).toBe(1);
  });

  it('falls back to wording when an inserted clause shifts the numbering', () => {
    const a = [
      clause('4.1', 'Delivery shall be made DDP Hamburg (Incoterms 2020).'),
      clause('4.2', 'If delivery is delayed for any reason, the Supplier shall pay liquidated damages of 2% of the order value per day of delay, without any cap.'),
      clause('4.3', "Force majeure shall not excuse the Supplier's delivery obligations under this Agreement."),
    ];
    const b = [
      clause('4.1', 'Delivery shall be made DDP Hamburg (Incoterms 2020).'),
      clause('4.2', 'The Supplier shall also pay a penalty of 5% of the invoice value per week for late or incomplete shipping documents.'),
      clause('4.3', 'If delivery is delayed for any reason, the Supplier shall pay liquidated damages of 1% of the order value per day of delay, capped at 20% of the order value.'),
      clause('4.4', "Force majeure shall not excuse the Supplier's delivery obligations under this Agreement."),
    ];
    expect(alignClauses(a, b).map((p) => [p.before?.id ?? null, p.after?.id ?? null, p.match])).toEqual([
      ['4.1', '4.1', 'number'],
      [null, '4.2', null],
      ['4.2', '4.3', 'fuzzy'],
      ['4.3', '4.4', 'fuzzy'],
    ]);
  });

  it('reports deleted clauses in their original position, and a rewrite in place as the same clause', () => {
    const a = [clause('1.1', 'Alpha beta gamma delta epsilon zeta.'), clause('1.2', 'The Customer may export all data for sixty days after termination.'), clause('1.3', 'Notices shall be sent by registered post to the address above.')];
    const b = [clause('1.1', 'Alpha beta gamma delta epsilon zeta.'), clause('1.2', 'Notices shall be sent by e-mail to the address above.')];
    const pairs = alignClauses(a, b);
    expect(pairs.map((p) => [p.before?.id ?? null, p.after?.id ?? null])).toEqual([['1.1', '1.1'], ['1.2', null], ['1.3', '1.2']]);
    // Same number, same heading, mostly new words: still one clause, not a delete plus an add.
    const rewritten = alignClauses([clause('2.1', 'The Supplier shall deliver the goods within thirty days of each order.')], [clause('2.1', 'The Supplier shall ship within ten days and notify the Distributor of each dispatch in writing.')]);
    expect(rewritten).toHaveLength(1);
    expect(rewritten[0].match).toBe('number');
  });

  it('a new clause that takes over a number does not steal the match from the moved original', () => {
    const a = [clause('4.2', 'The Supplier shall pay liquidated damages of 2% of the order value per day of delay.')];
    const b = [clause('4.2', 'The Supplier shall pay liquidated damages of 5% of the invoice value per week for late documents.'), clause('4.3', 'The Supplier shall pay liquidated damages of 1% of the order value per day of delay.')];
    expect(similarity(a[0].text, b[0].text)).toBeGreaterThanOrEqual(0.5);
    expect(alignClauses(a, b).map((p) => [p.before?.id ?? null, p.after?.id ?? null, p.match])).toEqual([[null, '4.2', null], ['4.2', '4.3', 'fuzzy']]);
  });

  it('does not pair unrelated clauses that merely share a number', () => {
    const pairs = alignClauses([clause('3.1', 'The Distributor shall pay each invoice within thirty days.', 'Payment')], [clause('3.1', 'This Agreement is governed by the laws of Germany.', 'Law')]);
    expect(pairs.map((p) => [p.before?.id ?? null, p.after?.id ?? null])).toEqual([[null, '3.1'], ['3.1', null]]);
  });

  it('works on unnumbered documents (paragraph ids shift when a paragraph is inserted)', () => {
    const p1 = 'The Supplier shall deliver the goods to the warehouse of the Distributor every month.';
    const p2 = 'The Distributor shall pay every invoice within thirty days of the invoice date.';
    const extra = 'A completely new paragraph about audit rights and inspection of the books on request.';
    const a = segment(`${p1}\n\n${p2}`);
    const b = segment(`${p1}\n\n${extra}\n\n${p2}`);
    expect(alignClauses(a, b).map((p) => [p.before?.id ?? null, p.after?.id ?? null])).toEqual([['P1', 'P1'], [null, 'P2'], ['P2', 'P3']]);
  });

  it('similarity is 1 for identical text, 0 for disjoint text, and ignores case and punctuation', () => {
    expect(similarity('Pay within 30 days.', 'pay within 30 days')).toBe(1);
    expect(similarity('alpha beta', 'gamma delta')).toBe(0);
    expect(similarity('a b c d', 'a b x y')).toBe(0.5);
  });
});

describe('diffClause (word level, side by side)', () => {
  const before = 'The Distributor shall pay each invoice within one hundred twenty (120) days of receipt.';
  const after = 'The Distributor shall pay each invoice within ninety (90) days of receipt.';
  const join = (ops: { text: string }[]) => ops.map((o) => o.text).join('');

  it('reconstructs both versions and changes only the edited words', () => {
    const ops = diffClause(before, after);
    const { left, right } = sideBySide(ops);
    expect(join(left)).toBe(before);
    expect(join(right)).toBe(after);
    expect(join(ops.filter((o) => o.kind === 'del'))).toContain('120');
    expect(join(ops.filter((o) => o.kind === 'ins'))).toContain('90');
    expect(join(ops.filter((o) => o.kind === 'eq'))).toContain('The Distributor shall pay each invoice within');
    expect(left.some((o) => o.kind === 'ins')).toBe(false);
    expect(right.some((o) => o.kind === 'del')).toBe(false);
  });

  it('treats a figure with separators as one word', () => {
    const ops = diffClause('shall not exceed EUR 1,000.', 'shall not exceed EUR 50,000.');
    expect(ops).toEqual([{ kind: 'eq', text: 'shall not exceed EUR ' }, { kind: 'del', text: '1,000' }, { kind: 'ins', text: '50,000' }, { kind: 'eq', text: '.' }]);
  });

  it('handles added, deleted and identical clauses', () => {
    expect(diffClause('', 'New clause.')).toEqual([{ kind: 'ins', text: 'New clause.' }]);
    expect(diffClause('Old clause.', '')).toEqual([{ kind: 'del', text: 'Old clause.' }]);
    expect(diffClause('Same.', 'Same.')).toEqual([{ kind: 'eq', text: 'Same.' }]);
  });
});

describe('riskDeltas', () => {
  const doc = (body: string) => `This Agreement is between Stratus Ledger Inc. (the "Provider") and Acme Bakery Ltd. (the "Customer").\n\n1. Terms\n${body}`;
  const run = (body: string, youName: string | null) => {
    const text = doc(body);
    const parties = detectParties(text);
    const you = parties.find((p) => p.name === youName) ?? null;
    return { findings: runRules(segment(text), makeContext(parties, you)), you };
  };
  const cap12 = "1.1 The Provider's aggregate liability shall not exceed the fees paid by the Customer in the twelve (12) months preceding the claim.";
  const cap3 = "1.1 The Provider's aggregate liability shall not exceed the fees paid by the Customer in the three (3) months preceding the claim.";

  it('reports a lowered cap with both numbers, as worse for the party the cap leaves exposed', () => {
    const b = run(cap12, 'Customer');
    const a = run(cap3, 'Customer');
    const [d] = riskDeltas(b.findings, a.findings, a.you);
    expect(d.text).toBe("Provider's liability cap lowered from 12 months of fees to 3 months of fees — rating moved from negotiate to high risk.");
    expect(d.effect).toBe('worse');
    expect(d.kind).toBe('escalated');
  });

  it('flips with the seat: the same lowered cap is better for the capped party', () => {
    const b = run(cap12, 'Provider');
    const a = run(cap3, 'Provider');
    const [d] = riskDeltas(b.findings, a.findings, a.you);
    expect(d.text).toContain('lowered from 12 months of fees to 3 months of fees');
    expect(d.effect).toBe('better');
  });

  it('reports new red flags and removed risks', () => {
    const none = run('1.1 The parties shall cooperate in good faith.', 'Customer');
    const flag = run('1.1 The Provider may modify this Agreement at any time by posting a revised version on its website.', 'Customer');
    const introduced = riskDeltas(none.findings, flag.findings, flag.you);
    expect(introduced.map((d) => [d.kind, d.effect, d.text])).toEqual([['introduced', 'worse', 'New red flag introduced: Other side can change the contract unilaterally.']]);
    const removed = riskDeltas(flag.findings, none.findings, none.you);
    expect(removed.map((d) => [d.kind, d.effect, d.text])).toEqual([['removed', 'better', 'Risk removed: Other side can change the contract unilaterally.']]);
  });

  it('a number that moves without changing the rating still gets a direction', () => {
    const b = run('1.1 The Customer shall pay each invoice within one hundred twenty (120) days of receipt.', 'Provider');
    const a = run('1.1 The Customer shall pay each invoice within ninety (90) days of receipt.', 'Provider');
    const [d] = riskDeltas(b.findings, a.findings, a.you);
    expect(d.text).toBe('Payment term shortened from 120 days to 90 days — still rated high risk.');
    expect(d.effect).toBe('better');
    // The payer sees the same edit the other way round.
    const b2 = run('1.1 The Customer shall pay each invoice within one hundred twenty (120) days of receipt.', 'Customer');
    const a2 = run('1.1 The Customer shall pay each invoice within ninety (90) days of receipt.', 'Customer');
    expect(riskDeltas(b2.findings, a2.findings, a2.you)[0].effect).toBe('worse');
  });

  it('identical findings produce no delta', () => {
    const x = run(cap3, 'Customer');
    expect(riskDeltas(x.findings, x.findings, x.you)).toEqual([]);
  });
});

describe('compareVersions on the fictional sample and its fictional revised draft', () => {
  const cmp = compareVersions(V1, V2, 'Supplier');

  it('the revised sample is labelled fictional', () => {
    expect(V2.split('\n')[0]).toMatch(/^FICTIONAL SAMPLE CONTRACT \(REVISED DRAFT/);
    expect(V2).toContain('Not a real agreement');
  });

  it('finds the changes, the renumbering and a verdict for each', () => {
    expect(cmp.changes.map((c) => [changeRef(c), c.verdict])).toEqual([
      ['3.1', 'better'],
      ['4.1', 'neutral'],
      ['4.2 (new)', 'worse'],
      ['4.3 (was 4.2)', 'better'],
      ['6.1', 'worse'],
      ['7.2', 'better'],
      ['11.1', 'worse'],
    ]);
    expect(cmp.renumbered).toEqual([{ from: '4.2', to: '4.3' }, { from: '4.3', to: '4.4' }]);
    expect(cmp.unchanged).toBe(14);
    expect(cmp.preamble).not.toBeNull();
    const texts = cmp.changes.flatMap((c) => c.deltas.map((d) => d.text));
    expect(texts).toContain('New red flag introduced: Uncapped penalty / liquidated damages.');
    expect(texts).toContain('Delay penalty lowered from 2% per day to 1% per day; the penalty is now capped — still rated high risk.');
    expect(texts).toContain("Distributor's liability cap raised from EUR 1,000 to EUR 50,000 — rating moved from high risk to negotiate.");
    expect(texts).toContain('Non-compete period extended from 3 years to 5 years — still rated high risk.');
  });

  it('writes the top summary with counts and the risk index before and after', () => {
    expect(cmp.summary).toBe(`Their revision made 7 changes: 3 worse for you, 3 better, 1 neutral; risk index ${cmp.risk.before} → ${cmp.risk.after}.`);
    expect(cmp.risk.before).toBeGreaterThan(80);
    expect(cmp.risk.after).toBeGreaterThanOrEqual(cmp.risk.before);
  });

  it('the other seat sees every non-neutral verdict flipped; a neutral review speaks of riskier/safer', () => {
    const them = compareVersions(V1, V2, 'Distributor');
    const flip = { worse: 'better', better: 'worse', neutral: 'neutral' } as const;
    expect(them.changes.map((c) => c.verdict)).toEqual(cmp.changes.map((c) => flip[c.verdict]));
    const neutral = compareVersions(V1, V2, null);
    expect(neutral.summary).toMatch(/^The revision made 7 changes: 3 riskier, 3 safer, 1 neutral; risk index \d+ → \d+\.$/);
    expect(verdictLabel('worse', null)).toBe('Riskier');
    expect(verdictLabel('worse', cmp.you)).toBe('Worse for you');
  });

  it('identical versions: no changes', () => {
    const same = compareVersions(V1, V1, 'Supplier');
    expect(same.changes).toEqual([]);
    expect(same.preamble).toBeNull();
    expect(same.summary).toMatch(/^No clause-level changes/);
  });

  it('exports the change list into the e-mail draft', () => {
    const mail = compareEmail(cmp);
    expect(mail).toContain('Dear Distributor team,');
    expect(mail).toContain('accept the changes to clauses 3.1, 4.3 (was 4.2) and 7.2');
    expect(mail).toMatch(/1\. Clause 4\.2 \(new\) \(Delivery\) — New red flag introduced/);
    expect(mail).toMatch(/2\. Clause 6\.1 \(Exclusivity\) — Non-compete period extended from 3 years to 5 years/);
    expect(mail).toContain('Proposed wording: "');
    expect(mail).toContain('wording changes in clause 4.1');
    expect(mail).not.toMatch(/\n\n\n/);
  });

  it('exports the change list into the .docx as tracked changes with the verdict under each clause', async () => {
    const items = comparisonRedline(cmp);
    const xml = redlineDocumentXml('Comparison', items, 'Not legal advice.', '2026-01-01T00:00:00Z', 'Revised draft');
    expect(xml).toContain('Clause 4.3 (was 4.2) — Delivery — Better for you');
    expect(xml).toContain('<w:delText xml:space="preserve">one hundred twenty (120</w:delText>');
    expect(xml).toContain('<w:t xml:space="preserve">ninety (90</w:t>');
    expect(xml).toContain('w:author="Revised draft"');
    expect(xml).toContain('• Non-compete period extended from 3 years to 5 years');
    expect(xml).toContain('• No rule-detected risk change; read the new wording.');
    const zip = await JSZip.loadAsync(await (await redlineDocx('Comparison', items, 'Not legal advice.', 'Revised draft')).arrayBuffer());
    expect(await zip.file('word/document.xml')!.async('string')).toContain('<w:ins ');
  });
});

describe('optional AI: explains deltas only, behind the same quote / number checks and party masking', () => {
  const cmp = compareVersions(V1, V2, 'Supplier');
  const byRef = (ref: string) => cmp.changes.find((c) => changeRef(c) === ref)!;

  const head = 'This Agreement is made between Halcyon Olive Works Ltd. (the "Supplier") and Nordwind Retail Group AG (the "Distributor").\n\n1. Terms\n';
  const named = compareVersions(
    `${head}1.1 Halcyon Olive Works Ltd. shall send each invoice to legal@nordwind-retail.example and the Distributor shall pay it within thirty (30) days.\n1.2 Each party shall act in good faith.`,
    `${head}1.1 Halcyon Olive Works Ltd. shall send each invoice to legal@nordwind-retail.example and the Distributor shall pay it within ninety (90) days.\n1.2 Each party shall act in good faith.`,
    'Supplier',
  );

  it('sends only the changed clauses, with party names and identifiers masked', () => {
    const sample = buildExplainRequest(cmp).req;
    expect(sample.mode).toBe('compare');
    expect(sample.changes).toHaveLength(7);
    expect(JSON.stringify(sample)).not.toContain('extra virgin olive oil'); // clause 1.1 did not change, so it is not sent
    const { req, map, redactions } = buildExplainRequest(named);
    const wire = JSON.stringify(req);
    expect(req.changes).toHaveLength(1);
    expect(req.changes[0].after).toContain('[PARTY_A] shall send each invoice to [EMAIL_1]');
    expect(wire).not.toContain('Halcyon');
    expect(wire).not.toContain('legal@nordwind-retail.example');
    expect(wire).not.toContain('good faith');
    expect(Object.values(map)).toContain('Halcyon Olive Works Ltd.');
    expect(redactions).toBe(4);
  });

  it('keeps a grounded explanation, discards invented quotes and invented numbers, never touches verdicts', () => {
    const ai = {
      model: 'claude-haiku-5-5',
      explanations: [
        { id: byRef('6.1').id, quote: 'for five (5) years thereafter', explanation: 'The lock-out after the contract ends grows from 3 to 5 years.' },
        { id: byRef('3.1').id, quote: 'within ninety (90) days of receipt', explanation: 'You still wait 90 days, which costs about EUR 37,500 in financing.' },
        { id: byRef('7.2').id, quote: 'The Distributor accepts unlimited liability for everything.', explanation: 'Their cap is gone.' },
        { id: byRef('4.1').id, quote: 'DDP', explanation: 'The delivery point moved.' },
        { id: 'c99', quote: 'whatever text this may be here', explanation: 'Ghost.' },
      ],
    };
    const out = applyExplanations(cmp, ai, {});
    expect(out.kept).toBe(1);
    expect(out.changes.find((c) => c.id === byRef('6.1').id)!.ai).toEqual({ explanation: 'The lock-out after the contract ends grows from 3 to 5 years.', quote: 'for five (5) years thereafter' });
    expect(out.rejected.map((r) => [r.clause, r.reason])).toEqual([
      ['3.1', 'unsupported-numbers'],
      ['7.2', 'quote-not-found'],
      ['4.1', 'quote-too-short'],
      ['?', 'unknown-change'],
    ]);
    expect(out.rejected[0].detail).toBe('37500');
    expect(out.changes.map((c) => c.verdict)).toEqual(cmp.changes.map((c) => c.verdict));
    expect(out.changes.map((c) => c.deltas)).toEqual(cmp.changes.map((c) => c.deltas));
  });

  it('restores masked party names in kept explanations', () => {
    const { map } = buildExplainRequest(named);
    const out = applyExplanations(named, { model: 'm', explanations: [{ id: 'c1', quote: '[PARTY_A] shall send each invoice to [EMAIL_1]', explanation: '[PARTY_A] now waits 90 days instead of 30.' }] }, map);
    expect(out.changes[0].ai).toEqual({ explanation: 'Halcyon Olive Works Ltd. now waits 90 days instead of 30.', quote: 'Halcyon Olive Works Ltd. shall send each invoice to legal@nordwind-retail.example' });
  });

  it('an AI failure leaves the rule-based comparison untouched', async () => {
    const out = await explainChanges(cmp, async () => {
      throw new Error('AI rate-limited. Running offline rules only.');
    });
    expect(out.changes).toBe(cmp.changes);
    expect(out.meta.error).toMatch(/rate-limited/);
    expect(out.meta.kept).toBe(0);
  });

  it('server: validates the compare request and uses the compare prompt and schema (stubbed client, no network)', async () => {
    expect(validateCompare({ mode: 'compare', changes: [] })).toMatch(/changes\[\] is required/);
    expect(validateCompare({ mode: 'compare', changes: [{ id: 'c1', before: 'a' }] })).toMatch(/Each change needs/);
    const { req } = buildExplainRequest(cmp);
    let seen: { system?: string; messages?: { content: string }[]; output_config?: { format?: { schema?: { required?: string[] } } } } = {};
    const client = {
      messages: {
        create: async (params: unknown) => {
          seen = params as typeof seen;
          return { model: 'stub-model', stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ explanations: [{ id: 'c1', quote: 'q', explanation: 'e' }] }) }] };
        },
      },
    };
    const res = await handleAnalyze(req satisfies CompareAiRequest, client as never);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ model: 'stub-model', explanations: [{ id: 'c1', quote: 'q', explanation: 'e' }] });
    expect(seen.system).toContain('You cannot change the verdict');
    expect(seen.output_config?.format?.schema?.required).toEqual(['explanations']);
    expect(seen.messages?.[0].content).toContain('<changes_json>');
    expect(seen.messages?.[0].content).not.toContain('Halcyon');
    expect((await handleAnalyze({ mode: 'compare', changes: [] }, client as never)).status).toBe(400);
  });
});
