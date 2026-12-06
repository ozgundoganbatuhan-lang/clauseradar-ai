#!/usr/bin/env node
/**
 * Rules-only evaluation on 80 real CUAD contracts, scored against CUAD's own EXPERT annotations (not ours).
 * No AI call is ever made by this script.
 *
 *   node scripts/eval-cuad.mjs                 dev split (40 contracts), the only split used while tuning rules
 *   node scripts/eval-cuad.mjs --split test    held-out test split (40 contracts); every test run is appended to
 *                                              docs/eval/cuad-test-runs.jsonl with a hash of the rule engine
 *   node scripts/eval-cuad.mjs --verbose       per-span misses and unmatched flags (dev only)
 *   node scripts/eval-cuad.mjs --json          machine-readable totals
 *
 * Unit = span. A CUAD expert span of a target category (14 risk-relevant categories, fixed before tuning, see
 * samples/external/cuad-eval-subset.json) is FOUND when a red or amber rule finding quotes a sentence that
 * overlaps it. Recall = found spans / spans. Precision = red/amber findings that overlap a target span / all
 * red/amber findings. The engine runs side-neutral (no "you"), so the raw severity is scored.
 * Precision is strict: flags on topics CUAD does not annotate (payment terms, FX, data use) count as wrong.
 */
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const split = argv.includes('--split') ? argv[argv.indexOf('--split') + 1] : 'dev';
const verbose = argv.includes('--verbose');
if (split === 'test' && (verbose || argv.includes('--verbose-new'))) throw new Error('--verbose is dev-only: test errors must not be inspected while tuning');

const outdir = join(root, 'node_modules/.cache/clauseradar-eval');
mkdirSync(outdir, { recursive: true });
await build({
  stdin: { contents: `export { analyze, prepare } from './src/engine/analyze.ts'; export { normaliseText } from './src/engine/segment.ts'; export { spot, SPOT_CATEGORIES } from './src/engine/spotter.ts';`, resolveDir: root, loader: 'ts' },
  bundle: true, format: 'esm', platform: 'node', outfile: join(outdir, 'cuad-engine.mjs'), packages: 'external', logLevel: 'error',
});
const { analyze, prepare, normaliseText, spot, SPOT_CATEGORIES } = await import(pathToFileURL(join(outdir, 'cuad-engine.mjs')).href + `?t=${Date.now()}`);

const subset = JSON.parse(readFileSync(join(root, 'samples/external/cuad-eval-subset.json'), 'utf8'));
const contracts = subset.contracts.filter((c) => c.split === split);
// Round 7: expert spans of the 13 clause-spotter categories, same contracts, same split (scripts/cuad-subset-new.py).
const spansNew = Object.fromEntries(JSON.parse(readFileSync(join(root, 'samples/external/cuad-eval-spans-new.json'), 'utf8')).contracts.map((c) => [c.sha256, c.spans]));
const nw = { spans: 0, found: 0, flags: 0, onTarget: 0, perCat: Object.fromEntries(SPOT_CATEGORIES.map((k) => [k, { spans: 0, found: 0, flags: 0, onTarget: 0 }])) };
const missesNew = [], straysNew = [];
const collapse = (s) => s.replace(/\s+/g, ' ').trim();
const norm = (s) => collapse(normaliseText(s));

const perCat = {};
let spans = 0, found = 0, flags = 0, flagsOnTarget = 0, clauses = 0;
const misses = [], strays = [];
for (const c of contracts) {
  const doc = norm(c.text);
  const res = await analyze(c.text, { youName: null, useAi: false });
  clauses += res.clauses.length;
  const text = normaliseText(c.text);
  const ranges = [];
  for (const f of res.findings) {
    if (f.severity === 'green') continue;
    const clause = res.clauses.find((x) => x.id === f.clauseId);
    const from = Math.max(0, collapse(text.slice(0, clause?.start ?? 0)).length - 5);
    const q = collapse(f.quote);
    const at = doc.indexOf(q, from) >= 0 ? doc.indexOf(q, from) : doc.indexOf(q);
    ranges.push({ a: at, b: at < 0 ? -1 : at + q.length, f });
  }
  const spanRanges = [];
  for (const s of c.spans) {
    const t = norm(s.text);
    const approx = Math.max(0, norm(c.text.slice(0, s.start)).length - 5);
    let at = doc.indexOf(t, approx);
    if (at < 0) at = doc.indexOf(t);
    if (at < 0) continue; // cannot be located after normalisation (counted as missing below)
    spanRanges.push({ a: at, b: at + t.length, s });
  }
  for (const s of c.spans) {
    const r = spanRanges.find((x) => x.s === s);
    spans++;
    const pc = (perCat[s.category] ??= { spans: 0, found: 0 });
    pc.spans++;
    const hit = r && ranges.some((x) => x.a >= 0 && x.a < r.b && r.a < x.b);
    if (hit) { found++; pc.found++; } else misses.push({ contract: c.title.slice(0, 60), category: s.category, text: s.text.slice(0, 220) });
  }
  for (const x of ranges) {
    flags++;
    if (x.a >= 0 && spanRanges.some((r) => x.a < r.b && r.a < x.b)) flagsOnTarget++;
    else strays.push({ contract: c.title.slice(0, 60), rule: x.f.ruleId, quote: x.f.quote.slice(0, 200) });
  }

  // Clause spotter: a span counts as found only when a spot of the SAME category quotes an overlapping sentence,
  // and a spot is on target only when it overlaps a span of its own category (strict, per category).
  const { clauses: cl } = prepare(c.text);
  const spotRanges = spot(cl).map((sp) => {
    const clause = cl.find((x) => x.id === sp.clauseId);
    const from = Math.max(0, collapse(text.slice(0, clause?.start ?? 0)).length - 5);
    const q = collapse(sp.quote);
    const at = doc.indexOf(q, from) >= 0 ? doc.indexOf(q, from) : doc.indexOf(q);
    return { a: at, b: at < 0 ? -1 : at + q.length, sp };
  });
  const newRanges = [];
  for (const s of spansNew[c.sha256] ?? []) {
    const t = norm(s.text);
    let at = doc.indexOf(t, Math.max(0, norm(c.text.slice(0, s.start)).length - 5));
    if (at < 0) at = doc.indexOf(t);
    newRanges.push({ a: at, b: at < 0 ? -1 : at + t.length, s });
  }
  for (const r of newRanges) {
    const pc = nw.perCat[r.s.category];
    nw.spans++; pc.spans++;
    const hit = r.a >= 0 && spotRanges.some((x) => x.sp.cuad === r.s.category && x.a >= 0 && x.a < r.b && r.a < x.b);
    if (hit) { nw.found++; pc.found++; } else missesNew.push({ contract: c.title.slice(0, 60), category: r.s.category, text: r.s.text.slice(0, 220) });
  }
  for (const x of spotRanges) {
    const pc = nw.perCat[x.sp.cuad];
    nw.flags++; pc.flags++;
    if (x.a >= 0 && newRanges.some((r) => r.s.category === x.sp.cuad && r.a >= 0 && x.a < r.b && r.a < x.b)) { nw.onTarget++; pc.onTarget++; }
    else straysNew.push({ contract: c.title.slice(0, 60), cat: x.sp.cuad, quote: x.sp.quote.slice(0, 200) });
  }
}

const pct = (a, b) => (b ? ((100 * a) / b).toFixed(1) : 'n/a');
const engineHash = createHash('sha256').update(readFileSync(join(root, 'src/engine/rules.ts'))).update(readFileSync(join(root, 'src/engine/segment.ts'))).digest('hex').slice(0, 12);
const spotterHash = createHash('sha256').update(readFileSync(join(root, 'src/engine/spotter.ts'))).update(readFileSync(join(root, 'src/engine/segment.ts'))).digest('hex').slice(0, 12);
const spotter = { spans: nw.spans, found: nw.found, recall: pct(nw.found, nw.spans), flags: nw.flags, flagsOnTarget: nw.onTarget, precision: pct(nw.onTarget, nw.flags), spotterHash,
  perCat: Object.fromEntries(Object.entries(nw.perCat).map(([k, v]) => [k, { ...v, recall: pct(v.found, v.spans), precision: pct(v.onTarget, v.flags) }])) };
const totals = { split, contracts: contracts.length, clauses, spans, found, recall: pct(found, spans), flags, flagsOnTarget, precision: pct(flagsOnTarget, flags), engineHash, perCat, spotter };
if (split === 'test') appendFileSync(join(root, 'docs/eval/cuad-test-runs.jsonl'), JSON.stringify({ at: new Date().toISOString(), ...totals, perCat: undefined, note: argv.filter((a) => a.startsWith('--note=')).join(' ').slice(7) }) + '\n');

if (argv.includes('--json')) console.log(JSON.stringify(totals, null, 1));
else {
  console.log(`CUAD ${split}: ${contracts.length} contracts, ${clauses} clauses, engine ${engineHash}`);
  console.log(`  span recall    ${found}/${spans} = ${pct(found, spans)}%`);
  console.log(`  flag precision ${flagsOnTarget}/${flags} = ${pct(flagsOnTarget, flags)}%  (strict)`);
  for (const [k, v] of Object.entries(perCat).sort((a, b) => b[1].spans - a[1].spans)) console.log(`  ${k.padEnd(36)} ${v.found}/${v.spans}`);
  console.log(`\nClause spotter (13 new categories), spotter ${spotterHash}`);
  console.log(`  span recall    ${nw.found}/${nw.spans} = ${spotter.recall}%`);
  console.log(`  spot precision ${nw.onTarget}/${nw.flags} = ${spotter.precision}%  (strict, same category)`);
  for (const [k, v] of Object.entries(spotter.perCat).sort((a, b) => b[1].spans - a[1].spans)) console.log(`  ${k.padEnd(28)} recall ${String(v.found).padStart(3)}/${String(v.spans).padEnd(3)} ${v.recall.padStart(5)}%   precision ${String(v.onTarget).padStart(3)}/${String(v.flags).padEnd(3)} ${v.precision.padStart(5)}%`);
}
if (verbose) {
  console.log('\n--- MISSES ---');
  for (const m of misses) console.log(`[${m.category}] ${m.contract} :: ${m.text.replace(/\s+/g, ' ')}`);
  console.log('\n--- FLAGS NOT ON A TARGET SPAN ---');
  for (const s of strays) console.log(`[${s.rule}] ${s.contract} :: ${s.quote.replace(/\s+/g, ' ')}`);
}
if (argv.includes('--verbose-new')) {
  if (split === 'test') throw new Error('--verbose-new is dev-only');
  const only = argv.find((a) => a.startsWith('--cat='))?.slice(6);
  console.log('\n--- SPOTTER MISSES ---');
  for (const m of missesNew) if (!only || m.category === only) console.log(`[${m.category}] ${m.contract} :: ${m.text.replace(/\s+/g, ' ')}`);
  console.log('\n--- SPOTS NOT ON A SAME-CATEGORY SPAN ---');
  for (const s of straysNew) if (!only || s.cat === only) console.log(`[${s.cat}] ${s.contract} :: ${s.quote.replace(/\s+/g, ' ')}`);
}
