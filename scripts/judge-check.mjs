// Runs the README / SUBMISSION "Try it in 60 seconds" steps against a running site and checks the exact numbers.
// Usage: node scripts/judge-check.mjs https://clauseradar-ai.vercel.app   (default http://localhost:5173)
// Safe on production: every POST to /api/analyze is aborted in the browser, so no AI call (and no spend) can happen.
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const base = (process.argv[2] || 'http://localhost:5173').replace(/\/$/, '');
const results = [];
const check = (step, ok, detail = '') => {
  results.push({ step, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${step}${detail ? `  (${detail})` : ''}`);
};

for (const path of ['/', '/og.png', '/ocr/worker.min.js', '/ocr/eng.traineddata.gz']) {
  const r = await fetch(base + path, { method: 'HEAD' }).catch(() => null);
  check(`GET ${path}`, r?.status === 200, `status ${r?.status ?? 'error'}`);
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
let posts = 0;
await page.route('**/api/analyze', (r) => {
  if (r.request().method() === 'POST') {
    posts++;
    return r.abort();
  }
  return r.continue();
});
// Judges may leave AI on; this script switches it off so it never triggers a paid call.
const aiOff = async () => {
  const toggle = page.getByTestId('ai-toggle');
  if ((await toggle.isEnabled()) && (await toggle.isChecked())) await toggle.uncheck({ force: true });
};
const text = (sel) => page.locator(sel).first().innerText();
const t = 20_000;

try {
  // 1. Instant demo.
  await page.goto(base + '/');
  await page.getByTestId('demo').click();
  await page.getByTestId('trust').waitFor({ timeout: t });
  const head = await text('.results-head');
  const stats = (await page.getByTestId('stats').innerText()).replace(/\s+/g, ' ');
  check('1 demo: 20 clauses, Supplier', /20 clauses/.test(head) && /Supplier/.test(head));
  check('1 demo: risk index 92 Severe', /\b92\b/.test(await page.getByTestId('risk-index').innerText()) && /Severe/i.test(stats));
  check('1 demo: 14 high · 3 negotiate · 1 ok', /14\b.*\b3\b.*\b1\b/.test(stats), stats.slice(0, 90));
  check('1 demo: Trust panel "Instant demo"', /Instant demo/.test(await page.getByTestId('trust').innerText()));

  // 2. FX slider, §4.2 and §9.1 market check.
  await page.locator('#fx-move').fill('25');
  const fx = await page.getByTestId('fx').innerText();
  check('2 FX: EUR 480,000 and 120,000 at 25%', /480,000/.test(fx) && /120,000/.test(fx));
  const c42 = await page.locator('[data-testid="finding"][data-clause="4.2"]').first().innerText();
  check('2 §4.2 verbatim quote', /verbatim quote/i.test(c42) && /50 days/.test(c42));
  const c91 = await page.locator('[data-testid="finding"][data-clause="9.1"]').first().innerText();
  check('2 §9.1 market check 97 / 74% / median 90', /97 CUAD contracts/.test(c91) && /74%/.test(c91) && /median 90 days/.test(c91));

  // 3. Flip to the Distributor, AI off.
  await page.getByRole('button', { name: 'Change party / AI' }).click();
  await page.getByTestId('party-Distributor').click();
  await aiOff();
  await page.getByTestId('analyze').click();
  await page.getByTestId('trust').waitFor({ timeout: t });
  const stats3 = (await page.getByTestId('stats').innerText()).replace(/\s+/g, ' ');
  check('3 Distributor: 12 Low risk', /\b12\b/.test(await page.getByTestId('risk-index').innerText()) && /Low risk/i.test(stats3), stats3.slice(0, 60));
  check('3 §7.2 in your favour', await page.getByText(/In your favour: very low liability cap/).first().isVisible());

  // 4. Recorded Claude review.
  await page.goto(base + '/');
  await page.getByTestId('demo-recorded').click();
  await page.getByTestId('recorded-badge').waitFor({ timeout: t });
  await page.waitForTimeout(800);
  const trust4 = await page.getByTestId('trust').innerText();
  check('4 recorded: badge 4 Dec 2026', /4 Dec 2026/i.test(await page.getByTestId('recorded-badge').innerText()));
  check('4 recorded: risk index 93', /93/.test(await page.getByTestId('risk-index').innerText()));
  check('4 recorded: 17 of 17 AI claims verified', /17\s*of 17 AI claims verified/.test(trust4));
  check('4 recorded: header "Recorded run"', /Recorded run/.test(await page.getByTestId('ai-status').innerText()));
  await page.goto(base + '/');
  await page.getByTestId('sample-cuad').click();
  await page.getByTestId('recorded-badge').waitFor({ timeout: t });
  await page.waitForTimeout(800);
  check('4 CUAD card: 13 of 13 verified', /13\s*of 13 AI claims verified/.test(await page.getByTestId('trust').innerText()));

  // 5. Compare.
  await page.goto(base + '/');
  await page.getByTestId('demo-compare').click();
  const sum = await page.getByTestId('compare-summary').innerText({ timeout: t });
  check('5 compare: 7 changes, 3/3/1, 92 → 94', /7 changes: 3 worse for you, 3 better, 1 neutral; risk index 92 → 94/.test(sum), sum);

  // 6. OCR of a photographed page (needs the repo's samples/ folder).
  await page.goto(base + '/');
  await page.getByTestId('file-input').setInputFiles(new URL('../samples/scanned/export-distribution-photo.png', import.meta.url).pathname);
  await page.getByTestId('ocr-note').waitFor({ timeout: 180_000 });
  check('6 OCR: image not uploaded', /the image was not uploaded/.test(await page.getByTestId('ocr-note').innerText()));
  await page.getByTestId('party-Supplier').click();
  await aiOff();
  await page.getByTestId('analyze').click();
  await page.getByText('Uncapped penalty / liquidated damages').first().waitFor({ timeout: 30_000 });
  check('6 OCR scan: penalty + 120-day payment flags', await page.getByText('Payment term of 120 days').first().isVisible());

  // 7. Deadline calendar (.ics).
  await page.goto(base + '/');
  await page.getByTestId('demo').click();
  await page.getByTestId('trust').waitFor({ timeout: t });
  await page.getByTestId('tab-dates').click();
  await page.getByTestId('deadline-start').fill('2027-01-01');
  const opt = await page.locator('[data-testid="deadline"][data-kind="renewal-optout"]').innerText();
  check('7 deadlines: §9.1 renewal opt-out 5 Jul 2029', /5 Jul 2029/.test(opt) && /180/.test(opt));
  const icsDl = page.waitForEvent('download');
  await page.getByTestId('download-ics').click();
  const ics = readFileSync(await (await icsDl).path(), 'utf8');
  check('7 deadlines: .ics with 20290705 and the verbatim clause', /DTSTART;VALUE=DATE:20290705/.test(ics) && /successive three-year periods/.test(ics.replace(/\r\n /g, '')));

  // 8. What-if live redline.
  await page.getByTestId('tab-findings').click();
  const c91w = page.locator('[data-testid="finding"][data-clause="9.1"]').first();
  await c91w.getByTestId('whatif-open').click();
  await c91w.getByTestId('whatif-apply').click();
  check('8 what-if: §9.1 counter-proposal → 0 high, index 92 → 91', /0 high/.test(await c91w.getByTestId('whatif-after').innerText()) && /92 → 91/.test(await c91w.getByTestId('whatif-index').innerText()));

  // 9. Plain English + checklist.
  await page.getByTestId('plain-toggle').click();
  check('9 plain English: §4.2 "no top limit"', /no top limit/.test(await page.locator('[data-testid="finding"][data-clause="4.2"]').first().innerText()));
  let printed = 0;
  await page.exposeFunction('__printed', () => printed++);
  await page.evaluate(() => (window.print = () => window.__printed())); // no print dialog in the check
  await page.getByTestId('print-checklist').click();
  const pv = await page.getByTestId('checklist-preview').innerText({ timeout: t });
  check('9 checklist: on-screen preview first (14 fix / 3 push back), no print yet', /Fix before signing \(14\)/.test(pv) && /Push back if you can \(3\)/.test(pv) && printed === 0);
  await page.getByTestId('checklist-print-now').click();
  await page.waitForTimeout(200);
  check('9 checklist: Print is the second step', printed === 1 && /Fix before signing \(14\)/.test(await page.getByTestId('checklist').textContent()));
  await page.getByTestId('checklist-close').click();

  // 10. Share link round trip.
  await page.getByTestId('share').click();
  const link = await page.getByTestId('share-url').inputValue();
  const p2 = await browser.newPage();
  await p2.route('**/api/analyze', (r) => (r.request().method() === 'POST' ? (posts++, r.abort()) : r.continue()));
  await p2.goto(link);
  await p2.getByTestId('shared-badge').waitFor({ timeout: t });
  check('10 share link: reopens with risk 92, 18 of 18 quotes', /92/.test(await p2.getByTestId('risk-index').innerText()) && /18 of 18 quotes/.test(await p2.getByTestId('shared-note').innerText()), `${link.length} chars`);
  await p2.close();

  // 11. Open-licence template library.
  await page.goto(base + '/');
  await page.getByTestId('sample-cp-psa').click();
  await aiOff();
  await page.getByTestId('analyze').click();
  await page.getByTestId('template-badge').waitFor({ timeout: t });
  check('11 library: Common Paper PSA as Customer → 40, CC BY 4.0', /40/.test(await page.getByTestId('risk-index').innerText()) && /CC BY 4\.0/.test(await page.getByTestId('template-badge').innerText()));

  // 12. Coverage map on the PSA: clause spotter (CUAD-measured), experimental tax checks, blind spots.
  await page.getByTestId('tab-coverage').click();
  const cov = await page.getByTestId('coverage').innerText();
  const cuads = await page.getByTestId('spot').evaluateAll((els) => els.map((e) => e.getAttribute('data-cuad')));
  check('12 coverage: PSA review points (assignment, licence, insurance, warranty)', ['Anti-Assignment', 'License Grant', 'Insurance', 'Warranty Duration'].every((c) => cuads.includes(c)), `${cuads.length} spots`);
  check('12 coverage: §12.6 anti-assignment scored on CUAD test (74% / 87%)', /recall 74% · precision 87%/.test(cov));
  const taxRules = await page.getByTestId('tax-note').evaluateAll((els) => els.map((e) => e.getAttribute('data-rule')));
  check('12 tax: experimental label + withholding and VAT on §4.3', /experimental — not evaluated/i.test(await page.getByTestId('tax-head').innerText()) && taxRules.includes('tax-withholding') && taxRules.includes('tax-indirect'));
  check('12 blind spots: 13 topics, indemnities mentioned in the PSA', (await page.getByTestId('blind-spot').count()) === 13 && /Indemnities[\s\S]{0,200}touch on it in/.test(cov));
  check('12 law scope: no governing law detected → EU/US note', /No governing law detected/.test(await page.getByTestId('law-scope').innerText()));
  await page.getByTestId('tab-findings').click();
  const psaText = await page.locator('.sidepane').innerText();
  check('12 PSA (services): no Data Act, Product Liability, Trade Mark, P2B or UCC Article 2 references', !/2023\/2854|2024\/2853|2017\/1001|2019\/1150|UCC Article 2/.test(psaText));
  check('12 PSA §2.1: carve-out respected (no "pre-existing IP" card)', !/pre-existing IP/i.test(psaText));

  // 13. Relevant law on the demo (German law chosen): §3.2 late-payment interest.
  await page.goto(base + '/');
  await page.getByTestId('demo').click();
  await page.getByTestId('trust').waitFor({ timeout: t });
  check('13 law scope: German law detected, CISG not excluded', /German law chosen/.test(await page.getByTestId('law-scope').innerText()) && /does not exclude the CISG/.test(await page.getByTestId('law-scope').innerText()));
  const card32 = await page.locator('[data-testid="finding"][data-clause="3.2"]').first().innerText();
  check('13 §3.2 card text agrees with BGB § 288(6): no "may be excluded", points to a lawyer', !/may (?:also )?be excluded/i.test(card32) && /§ 288\(6\)/.test(card32) && /check with a lawyer/i.test(card32));
  const card61 = await page.locator('[data-testid="finding"][data-clause="6.1"]').first().innerText();
  check('13 §6.1 supplier restraint: no VBER Art. 5 / Commercial Agents reference (buyer-only rules)', !/2022\/720|VBER|86\/653/.test(card61) && /Art\. 101/.test(card61));
  const card31 = await page.locator('[data-testid="finding"][data-clause="3.1"]').first().innerText();
  check('13 §3.1 no "presumptively unfair"; §7.1 no Data Act / PLD / § 276(3)', !/presumptive/i.test(card31) && !/2023\/2854|2024\/2853|§ 276/.test(await page.locator('[data-testid="finding"][data-clause="7.1"]').first().innerText()));
  check('13 badge reads "Check with a lawyer", never "VERIFY"', !/\bverify\b/i.test(await page.locator('.sidepane').innerText()));
  const law32 = await page.locator('[data-testid="finding"][data-clause="3.2"]').first().getByTestId('law').innerText();
  check('13 §3.2 relevant law: BGB § 288 + Directive 2011/7/EU Art. 7(2), dated, with disclaimer', /BGB/.test(law32) && /2011\/7\/EU[^\n]*Art\. 7\(2\)/.test(law32) && /Checked 6 Dec 2026/.test(law32) && /qualified lawyer/.test(law32));
  const hrefs = await page.getByTestId('law').locator('a').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
  check('13 every law line links to an https source', hrefs.length > 0 && hrefs.every((h) => /^https:\/\//.test(h)), `${hrefs.length} links`);
  const all = (await page.locator('.sidepane').innerText()) + (await (async () => { await page.getByTestId('tab-coverage').click(); return page.getByTestId('coverage').innerText(); })());
  check('13 neutral wording: no "invalid / illegal / unenforceable / unlawful" in findings or coverage', !/\b(?:invalid|illegal|unenforceable|unlawful)\b/i.test(all));
} catch (e) {
  check('run', false, String(e).split('\n')[0]);
} finally {
  check('no POST /api/analyze sent', posts === 0, `${posts} aborted`);
  await browser.close();
}
const failed = results.filter((r) => !r.ok).length;
console.log(failed ? `\n${failed} check(s) failed on ${base}` : `\nAll ${results.length} checks passed on ${base}`);
process.exit(failed ? 1 : 0);
