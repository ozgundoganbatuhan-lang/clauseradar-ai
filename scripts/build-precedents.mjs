#!/usr/bin/env node
/**
 * Builds src/engine/precedents.json: how often each clause type appears in CUAD, and the distribution of the key
 * numbers (renewal opt-out notice, termination-for-convenience notice, post-term non-compete length, liability cap
 * in months of fees) across the clauses that CUAD's expert annotators highlighted.
 *
 *   node scripts/build-precedents.mjs /path/to/CUADv1.json
 *
 * Source: CUAD v1 (The Atticus Project, CC BY 4.0), 510 commercial contracts filed with the US SEC.
 * Numbers are parsed from the annotated text with the SAME functions the rule engine uses (daysIn, monthsIn,
 * yearsIn), so a contract's value and the market values are read the same way. Spans without a parsable number are
 * counted in `withoutNumber`, not guessed. One value per contract (the first parsable span), so no contract counts twice.
 */
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outdir = join(root, 'node_modules/.cache/clauseradar-eval');
mkdirSync(outdir, { recursive: true });
await build({ stdin: { contents: `export { daysIn, monthsIn, yearsIn } from './src/engine/rules.ts';`, resolveDir: root, loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: join(outdir, 'nums.mjs'), logLevel: 'error' });
const { daysIn, monthsIn, yearsIn } = await import(pathToFileURL(join(outdir, 'nums.mjs')).href);

const data = JSON.parse(readFileSync(process.argv[2], 'utf8')).data;
const spansOf = (c, cat) => c.paragraphs[0].qas.filter((q) => q.id.split('__').pop() === cat).flatMap((q) => q.answers.map((a) => a.text.replace(/\s+/g, ' ')));

const PREVALENCE = ['Uncapped Liability', 'Cap On Liability', 'Liquidated Damages', 'Termination For Convenience', 'Renewal Term', 'Notice Period To Terminate Renewal', 'Non-Compete', 'Exclusivity', 'No-Solicit Of Customers', 'Ip Ownership Assignment', 'Minimum Commitment', 'Change Of Control', 'Most Favored Nation', 'Covenant Not To Sue'];
const prevalence = Object.fromEntries(PREVALENCE.map((cat) => [cat, data.filter((c) => spansOf(c, cat).length).length]));

const days = (s) => {
  const d = daysIn(s).filter((x) => x > 0 && x <= 730);
  if (d.length) return Math.min(...d);
  const m = monthsIn(s).filter((x) => x > 0 && x <= 24);
  return m.length ? Math.min(...m) * 30 : null;
};
function metric(cat, read, keep = () => true) {
  const values = [];
  let withoutNumber = 0;
  for (const c of data) {
    const spans = spansOf(c, cat).filter(keep);
    if (!spans.length) continue;
    const v = spans.map(read).find((x) => x != null);
    if (v == null) withoutNumber++;
    else values.push(v);
  }
  values.sort((a, b) => a - b);
  return { category: cat, values, withoutNumber };
}

const metrics = {
  // Days of notice needed to stop an automatic renewal.
  renewalNoticeDays: metric('Notice Period To Terminate Renewal', days),
  // Days of notice for termination without cause (shortest period stated in the clause).
  convenienceNoticeDays: metric('Termination For Convenience', days),
  // Months a non-compete lasts AFTER the contract ends (only clauses that say so).
  nonCompetePostTermMonths: metric('Non-Compete', (s) => {
    const y = yearsIn(s).filter((x) => x > 0 && x <= 10);
    const m = monthsIn(s).filter((x) => x > 0 && x <= 60);
    return y.length ? y[0] * 12 : m.length ? m[0] : null;
  }, (s) => /after|following|thereafter|termination|expiration/i.test(s)),
  // Liability caps expressed as N months of fees.
  capMonthsOfFees: metric('Cap On Liability', (s) => {
    if (!/fees|amounts? paid|paid or payable|payments/i.test(s)) return null;
    const m = monthsIn(s).filter((x) => x > 0 && x <= 60);
    return m.length ? m[0] : null;
  }),
};

const out = {
  source: 'CUAD v1, The Atticus Project, CC BY 4.0 (https://www.atticusprojectai.org/cuad). 510 commercial contracts from public SEC EDGAR filings.',
  method: 'Expert-annotated clause spans; numbers parsed with the rule engine\'s own daysIn/monthsIn/yearsIn; one value per contract; spans without a number are not guessed.',
  contracts: data.length,
  prevalence,
  metrics,
};
writeFileSync(join(root, 'src/engine/precedents.json'), JSON.stringify(out));
for (const [k, v] of Object.entries(metrics)) {
  const q = (p) => v.values[Math.floor(p * (v.values.length - 1))];
  console.log(k, 'n=', v.values.length, 'noNum=', v.withoutNumber, 'p10/50/90=', q(0.1), q(0.5), q(0.9));
}
console.log(prevalence);
