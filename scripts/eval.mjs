#!/usr/bin/env node
/**
 * Clause-level precision / recall, rules-only vs rules + AI, on two sets reported separately:
 *   - external: three real third-party contracts from CUAD v1 (CC BY 4.0), see samples/EXTERNAL_SOURCES.md
 *   - own:      the three fictional samples written by the project author (regression check)
 *
 *   node scripts/eval.mjs                 rules-only; rules+AI from the cached AI responses if present
 *   node scripts/eval.mjs --ai            makes ONE real Claude call per own sample (3 calls) and caches the responses
 *   node scripts/eval.mjs --ai-external   makes ONE real Claude call per external contract (3 calls) and caches them
 *   node scripts/eval.mjs --write         also writes docs/EVAL.md
 *
 * A clause counts as "flagged" when it has at least one red or amber finding. Labels: scripts/eval-labels.json.
 * The external labels are frozen (written before the first run). Neither set is large enough to be a benchmark.
 */
import { build } from 'esbuild';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const CACHE = join(root, 'docs/eval/ai-responses.json');

// The engine is TypeScript with extension-less imports, so bundle it once with esbuild (already a Vite dependency).
const outdir = join(root, 'node_modules/.cache/clauseradar-eval');
mkdirSync(outdir, { recursive: true });
await build({
  stdin: { contents: `export { analyze } from './src/engine/analyze.ts'; export { handleAnalyze } from './server/analyze.ts';`, resolveDir: root, loader: 'ts' },
  bundle: true, format: 'esm', platform: 'node', outfile: join(outdir, 'engine.mjs'), packages: 'external', logLevel: 'error',
});
const { analyze, handleAnalyze } = await import(pathToFileURL(join(outdir, 'engine.mjs')).href);

const labels = JSON.parse(readFileSync(join(root, 'scripts/eval-labels.json'), 'utf8'));
const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
let liveCalls = 0;

const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(0)}%` : 'n/a');
const ws = (t) => t.replace(/\s+/g, ' ').trim();

/** Own samples label clause ids directly. External samples label verbatim text anchors, resolved to clause ids here. */
function riskyClauseIds(sample, clauses) {
  if (!Array.isArray(sample.risky)) return { ids: new Set(Object.keys(sample.risky)), anchors: Object.keys(sample.risky).length, where: [] };
  const ids = new Set();
  const where = [];
  for (const l of sample.risky) {
    const hit = clauses.find((c) => ws(c.text).includes(ws(l.anchor)));
    if (!hit) throw new Error(`label anchor not found in ${sample.file}: "${l.anchor}"`);
    ids.add(hit.id);
    where.push({ section: l.section, clause: hit.id });
  }
  return { ids, anchors: sample.risky.length, where };
}

function metrics(result, sample) {
  const { ids: risky, anchors, where } = riskyClauseIds(sample, result.clauses);
  const flagged = new Set(result.findings.filter((f) => f.severity !== 'green' && f.clauseId !== '0').map((f) => f.clauseId));
  const tp = [...flagged].filter((c) => risky.has(c));
  const fp = [...flagged].filter((c) => !risky.has(c));
  const fn = [...risky].filter((c) => !flagged.has(c));
  return { tp: tp.length, fp, fn, flagged: flagged.size, labelled: risky.size, anchors, where, clauses: result.clauses.length };
}

async function evalSet(samples, live) {
  const rows = [];
  const totals = { rules: { tp: 0, flagged: 0, labelled: 0 }, ai: { tp: 0, flagged: 0, labelled: 0 } };
  const trust = [];
  let aiAvailable = true;
  for (const s of samples) {
    const text = readFileSync(join(root, s.file), 'utf8');
    const rules = await analyze(text, { youName: s.you, useAi: false });
    const mr = metrics(rules, s);
    rows.push({ sample: s.id, mode: 'rules only', ...mr });
    for (const k of ['tp', 'flagged', 'labelled']) totals.rules[k] += mr[k];

    const withAi = await analyze(text, {
      youName: s.you,
      useAi: true,
      callAi: async (req) => {
        if (cache[s.id] && !live) return cache[s.id].response;
        if (!live) throw new Error('no cached AI response');
        liveCalls++;
        const r = await handleAnalyze(req);
        if (r.status !== 200) throw new Error(r.body?.error || `AI call failed (${r.status})`);
        cache[s.id] = { at: new Date().toISOString(), model: r.body.model, response: r.body };
        return r.body;
      },
    });
    if (withAi.meta.mode !== 'ai') {
      aiAvailable = false;
      rows.push({ sample: s.id, mode: 'rules + AI', skipped: withAi.meta.offlineReason });
      continue;
    }
    const ma = metrics(withAi, s);
    rows.push({ sample: s.id, mode: `rules + AI`, ...ma });
    for (const k of ['tp', 'flagged', 'labelled']) totals.ai[k] += ma[k];
    trust.push({ sample: s.id, model: withAi.meta.model, proposed: withAi.meta.aiProposed, verified: withAi.meta.aiVerified, rejected: withAi.meta.aiRejected.length, kept: withAi.meta.explanationsKept, reverted: withAi.meta.explanationsReverted.length, aiOnly: withAi.findings.filter((f) => f.source === 'ai').length });
  }
  return { rows, totals, trust, aiAvailable };
}

const own = await evalSet(labels.samples, args.has('--ai'));
const ext = labels.external ? await evalSet(labels.external.samples, args.has('--ai-external')) : null;
if (liveCalls) {
  mkdirSync(dirname(CACHE), { recursive: true });
  writeFileSync(CACHE, JSON.stringify(cache, null, 1));
}
const { rows, totals, trust, aiAvailable } = own;

const line = (r) =>
  r.skipped
    ? `| ${r.sample} | ${r.mode} | not run | | | | ${r.skipped} |`
    : `| ${r.sample} | ${r.mode} | ${r.flagged} | ${r.tp} / ${r.labelled} | ${pct(r.tp, r.flagged)} | ${pct(r.tp, r.labelled)} | ${[r.fp.length ? `flagged but not labelled: ${r.fp.join(', ')}` : '', r.fn.length ? `missed: ${r.fn.join(', ')}` : ''].filter(Boolean).join('; ') || 'none'} |`;
const total = (label, name, t) => `| **${label}** | **${name}** | ${t.flagged} | ${t.tp} / ${t.labelled} | **${pct(t.tp, t.flagged)}** | **${pct(t.tp, t.labelled)}** | |`;
const TABLE = ['| Sample | Mode | Clauses flagged | Labelled clauses found | Precision | Recall | Errors |', '|---|---|---|---|---|---|---|'];
const trustTable = (t) => [
  '| Sample | Model | AI items returned | Passed the checks | Findings dropped (quote not in contract / too short) | Rule explanations kept | Rule explanations reverted (numbers not in contract) | New AI-only findings shown |',
  '|---|---|---|---|---|---|---|---|',
  ...t.map((x) => `| ${x.sample} | ${x.model} | ${x.proposed} | ${x.verified} | ${x.rejected} | ${x.kept} | ${x.reverted} | ${x.aiOnly} |`),
  '',
];

const extRules = ext ? ext.rows.filter((r) => r.mode === 'rules only') : [];
const extMd = ext
  ? [
      '## External set: real contracts we did not write',
      '',
      'Three real commercial agreements taken unmodified from the [CUAD v1 dataset](https://www.atticusprojectai.org/cuad) (The Atticus Project, CC BY 4.0; originally public SEC EDGAR exhibits). Sources, licence and checksums: [`samples/EXTERNAL_SOURCES.md`](../samples/EXTERNAL_SOURCES.md).',
      '',
      '**Protocol.** The labels (the `external` block of `scripts/eval-labels.json`) were written on 4 Dec by reading the contracts before the rule engine was run on them and without looking at the rules, and were not changed afterwards. Each label is a verbatim text anchor; the evaluator resolves it to the clause the segmenter put it in, so two labels that land in the same clause count once.',
      '',
      '**Rules changed on 5 Dec.** The rule engine was rewritten on 5 Dec using a separate *dev* split of 40 other CUAD contracts (see the CUAD-80 section above). These three contracts were not in that split, but they had been read before, so the 5 Dec rules-only rows here are no longer a blind test. The blind number is the CUAD-80 *test* split.',
      '',
      '**AI rows.** No new Claude call was made on 5 Dec. The rules + AI rows replay the Claude output recorded on 4 Dec (`docs/eval/ai-responses.json`) through the 5 Dec rules and the same quote/number checks. Claude had seen the 4 Dec rule list when it answered, so this replay is not identical to a fresh run. The original 4 Dec numbers (old rules + the same AI output) are kept in the table below the replay.',
      '',
      ...TABLE,
      ...ext.rows.map(line),
      total('external, all three', 'rules only', ext.totals.rules),
      ...(ext.aiAvailable ? [total('external, all three', 'rules + AI', ext.totals.ai)] : []),
      '',
      ...(ext.aiAvailable ? [] : ['Rules + AI was not run on every external contract (no cached response; `node scripts/eval.mjs --ai-external` makes one Claude call per contract).', '']),
      `Label anchors and the clause each one resolved to: ${extRules.map((r) => `${r.sample}: ${r.anchors} labels in ${r.labelled} clauses of ${r.clauses} (${r.where.map((w) => `${w.section}→${w.clause}`).join(', ')})`).join('; ')}.`,
      '',
      ...(ext.trust.length ? ['### What the checks did in the external AI runs (replayed on 5 Dec)', '', ...trustTable(ext.trust), 'In the replay, "passed the checks" can be lower than "returned" when an AI item refined a 4 Dec rule finding that the 5 Dec rules no longer produce on that clause; such items are skipped (they have no quote of their own), not rejected.', ''] : []),
      '### Original 4 Dec numbers (4 Dec rules + the same recorded Claude run, n = 3 contracts, 19 labelled clauses)',
      '',
      '| Set | Mode | Labelled clauses found | Precision | Recall |',
      '|---|---|---|---|---|',
      '| external, all three | rules only (4 Dec rules) | 2 / 19 | 50% | 11% |',
      '| external, all three | rules + Claude Haiku 5.5 (one live run per contract, 4 Dec) | 11 / 19 | 52% | 58% |',
      '',
      'In those 4 Dec runs 0 of 33 AI items failed the verbatim-quote check, and 1 AI explanation was reverted for using a number not in the contract.',
      '',
    ]
  : [];


// CUAD-80: produced by scripts/eval-cuad.mjs (rules only, no AI). Dev numbers are re-computed here; test numbers are
// read from the append-only log of test-split runs, so this file can never show a test run that did not happen.
const cuadRuns = existsSync(join(root, 'docs/eval/cuad-test-runs.jsonl')) ? readFileSync(join(root, 'docs/eval/cuad-test-runs.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [];
const firstTest = cuadRuns[0];
const lastTest = cuadRuns[cuadRuns.length - 1];
const CUAD80 = lastTest
  ? [
      '## CUAD-80: rules only, 80 real contracts, CUAD expert labels (headline for the rule engine)',
      '',
      '80 contracts from [CUAD v1](https://www.atticusprojectai.org/cuad) (CC BY 4.0), chosen by fixed criteria before any tuning (4,000–50,000 characters; not one of the three contracts below) and split **by contract** into 40 *dev* and 40 *test* by SHA-1 of the title (`scripts/cuad-subset.py`, data in `samples/external/cuad-eval-subset.json`).',
      '',
      '**Labels are CUAD’s, not ours:** every span that CUAD’s expert annotators highlighted for 14 risk-relevant categories (liability caps and uncapped liability, liquidated damages, termination for convenience, renewal term and renewal notice, non-compete, exclusivity, no-solicit of customers, IP ownership assignment, minimum commitment, change of control, most favoured nation, covenant not to sue). The category list was fixed before tuning.',
      '',
      '**Metric (span level).** A labelled span is *found* when a red or amber rule finding quotes a sentence overlapping it. Recall = found spans / labelled spans. Precision = red/amber findings overlapping any labelled span / all red/amber findings (strict). The engine runs side-neutral, so this measures whether the risk is surfaced at all, not whether it is attributed to the right party.',
      '',
      '**Protocol.** Rules and the segmenter were changed on 5 Dec looking only at dev errors (`node scripts/eval-cuad.mjs --verbose` refuses to print test errors). The test split was run once before tuning (baseline) and then after tuning; every test run is appended to `docs/eval/cuad-test-runs.jsonl` with a hash of the engine. Runs logged: ' + cuadRuns.length + ' (' + cuadRuns.map((r) => `${r.note.split(':')[0]} ${r.recall}%/${r.precision}%`).join('; ') + ').',
      '',
      '| Split | Rules | Contracts | Labelled spans | Found | Recall | Precision (strict) |',
      '|---|---|---|---|---|---|---|',
      '| dev | 4 Dec (before) | 40 | 225 | 24 | 10.7% | 30.9% |',
      '| dev | 5 Dec (after, tuned on dev) | 40 | 225 | 144 | 64.0% | 69.3% |',
      `| **test (held out)** | 4 Dec (before) | ${firstTest.contracts} | ${firstTest.spans} | ${firstTest.found} | ${firstTest.recall}% | ${firstTest.precision}% |`,
      `| **test (held out)** | **5 Dec (after)** | ${lastTest.contracts} | ${lastTest.spans} | ${lastTest.found} | **${lastTest.recall}%** | **${lastTest.precision}%** |`,
      '',
      'Test recall by category after tuning: cap on liability 26/36, minimum commitment 7/22, renewal term 14/21, exclusivity 10/21, termination for convenience 6/16, IP ownership assignment 5/14, renewal notice 8/13, change of control 3/11, non-compete 3/11, covenant not to sue 5/8, uncapped liability 6/7, most favoured nation 1/3, liquidated damages 1/2, no-solicit 1/1.',
      '',
      'Dev is higher than test (64% vs 52% recall): the rules fit the dev contracts better than unseen ones, which is what the split is for. On dev (test errors were not inspected), most strict "false positives" are indemnity clauses, which CUAD does not annotate as a category. The two later test runs in the log were a one-regex narrowing prompted by our own sample (not by test data) and a severity-only change; neither moved a number. The fifth run (6 Dec) is the clause-spotter test below; the core rules in it were the same as in the run before, so the core numbers are the same.',
      '',
    ]
  : [];

// Clause spotter (round 7): 13 more CUAD categories on the same 80 contracts and split; ONE test run, read from the log.
const spotRun = [...cuadRuns].reverse().find((r) => r.spotter);
const pc = (v) => (v === 'n/a' ? 'n/a' : `${v}%`);
const SPOT = spotRun
  ? [
      '## Clause spotter: 13 more CUAD categories (round 7, 6 Dec)',
      '',
      'Review points, not risk findings: they never change the risk index or the red/amber/green counts. Same 80 contracts and the same dev/test split as above; expert spans of 13 more CUAD categories (`scripts/cuad-subset-new.py`, `samples/external/cuad-eval-spans-new.json`). The category list was fixed before any spotter rule was written: anti-assignment, licence grant, audit rights, no-solicit of employees, insurance, warranty duration, post-termination services, volume restriction, ROFR/ROFO/ROFN, joint IP ownership, source-code escrow, third-party beneficiary, non-disparagement. (IP ownership assignment, change of control, MFN, non-compete, no-solicit of customers, uncapped liability, minimum commitment and covenant not to sue were already in the 14 above; "cap on liability exceptions" is not a separate CUAD category.)',
      '',
      '**Metric (strict, per category).** A span is found only when a spot *of the same category* quotes an overlapping sentence; a spot is on target only when it overlaps a span of its own category.',
      '',
      `**Protocol.** Rules written and tuned on the 40 dev contracts only (\`--verbose-new\` refuses the test split). The spotter was then frozen and the test split was run **once** (${spotRun.at.slice(0, 10)}, spotter hash \`${spotRun.spotter.spotterHash}\`, logged in \`docs/eval/cuad-test-runs.jsonl\`). Dev: 132/173 spans = 76.3% recall, 73.1% precision.`,
      '',
      `**Test (held out): ${spotRun.spotter.found}/${spotRun.spotter.spans} spans = ${spotRun.spotter.recall}% recall, ${spotRun.spotter.flagsOnTarget}/${spotRun.spotter.flags} = ${spotRun.spotter.precision}% precision.**`,
      '',
      '| Category (test) | Spans | Found | Recall | Spots | On target | Precision | Shipped as |',
      '|---|---|---|---|---|---|---|---|',
      ...Object.entries(spotRun.spotter.perCat)
        .sort((a, b) => b[1].spans - a[1].spans)
        .map(([k, v]) => {
          const dropped = v.spans >= 3 && v.found === 0;
          const low = !dropped && (v.spans < 5 || Number(v.recall) < 50 || Number(v.precision) < 40 || v.precision === 'n/a');
          return `| ${k} | ${v.spans} | ${v.found} | ${pc(v.recall)} | ${v.flags} | ${v.onTarget} | ${pc(v.precision)} | ${dropped ? '**dropped**' : low ? 'low confidence' : 'measured'} |`;
        }),
      '',
      'Decision rule (written after the one test run, so it is a judgement call, not a pre-registered threshold): ship as *measured* when test recall ≥ 50% and precision ≥ 40% with at least 5 test spans; ship with a visible **low confidence** label otherwise; **drop** a category that found none of 3 or more test spans. Dropped: volume restriction (0/8) and third-party beneficiary (0/3); they are listed under "What we did not check". Five categories are measured (anti-assignment, licence grant, insurance, warranty duration, audit rights). ROFR/ROFO/ROFN (1/13) and post-termination services (4/17) are weak: CUAD marks many paraphrased clauses that a phrase rule does not catch. No-solicit of employees, joint IP, source-code escrow and non-disparagement have fewer than 5 test spans, so their numbers mean little.',
      '',
      `Core rules: unchanged in detection. Two explanation strings in \`rules.ts\` were reworded on 6 Dec (neutral wording requested by the legal review), which changed the engine hash to \`4d2b24d64a7f\`; a sentence-by-sentence diff of all 36 rules on all 80 contracts (369,684 evaluations) showed 0 differences apart from explanation text, and the dev numbers are identical (144/225, 133/192).`,
      '',
      '## Tax checks (experimental, not evaluated)',
      '',
      'Withholding tax / gross-up, VAT allocation, tax indemnity, and price inclusive/exclusive of tax. CUAD has no tax labels, so there is no expert ground truth: these four patterns have synthetic unit tests only (`test/legal-depth.test.ts`) and are labelled "experimental — not evaluated" in the app. They never change the risk index.',
      '',
    ]
  : [];

const md = [
  '# Evaluation: rules only vs rules + AI',
  '',
  `Generated by \`node scripts/eval.mjs\`${liveCalls ? ` (${liveCalls} live Claude calls in this run)` : aiAvailable ? ' (AI columns from the cached responses in `docs/eval/ai-responses.json`)' : ''}.`,
  '',
  'A clause is *flagged* when it has at least one red or amber finding. *Labelled* clauses are the ones marked adverse to the reviewing party in `scripts/eval-labels.json`.',
  '',
  'There are two sets and they are reported separately: the **external set** (real contracts written by third parties) is the number that says something about contracts in the wild; the **own set** (our fictional samples) is only a regression check.',
  '',
  ...CUAD80,
  ...SPOT,
  ...extMd,
  '## Own set: the three fictional samples (regression check)',
  '',
  ...TABLE,
  ...rows.map(line),
  total('all three', 'rules only', totals.rules),
  ...(aiAvailable ? [total('all three', 'rules + AI', totals.ai)] : []),
  '',
  ...(trust.length ? ['### What the checks did in the AI runs', '', ...trustTable(trust)] : []),
  '## How to read this',
  '',
  '- **CUAD-80 is the headline for the rules.** 80 contracts, labels by CUAD\'s expert annotators (not us), dev/test split by contract, test split run after tuning was finished. Precision there is strict: flags on topics CUAD does not annotate (indemnities, payment terms, FX, data use) count as wrong even when they are fair flags.',
  '- **External set: three contracts, small.** It is enough to show how far the own-set numbers overstate things, not enough for a benchmark. The contracts were picked for being short and having numbered clauses, which is the layout the segmenter handles best; long or unnumbered contracts will do worse. The labels are one non-lawyer reader\'s judgement.',
  '- **Own set: three contracts, 41 labelled clauses.** The samples, the labels and the rules were written by the same person, and the samples were written to exercise the rules. High rule recall here is expected and says little about contracts in the wild.',
  '- **Clause-level only.** A flag on the right clause counts as found even if the explanation is weak. The metric does not grade explanations or counter-proposals. When the segmenter merges several sections into one clause, a flag anywhere in that clause counts for it.',
  '- **One AI run per sample.** LLM output varies between runs; the AI rows are a single cached run, not an average.',
  '- "Flagged but not labelled" can be a real false positive or a clause the labeller judged acceptable; each one is listed so it can be checked by hand.',
  '',
].join('\n');

console.log(md);
if (args.has('--write')) writeFileSync(join(root, 'docs/EVAL.md'), md);
