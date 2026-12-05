// Runs the README / SUBMISSION "Try it in 60 seconds" steps against a running site and checks the exact numbers.
// Usage: node scripts/judge-check.mjs https://clauseradar-ai.vercel.app   (default http://localhost:5173)
// Safe on production: every POST to /api/analyze is aborted in the browser, so no AI call (and no spend) can happen.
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
} catch (e) {
  check('run', false, String(e).split('\n')[0]);
} finally {
  check('no POST /api/analyze sent', posts === 0, `${posts} aborted`);
  await browser.close();
}
const failed = results.filter((r) => !r.ok).length;
console.log(failed ? `\n${failed} check(s) failed on ${base}` : `\nAll ${results.length} checks passed on ${base}`);
process.exit(failed ? 1 : 0);
