import { expect, test, type Page } from '@playwright/test';
import JSZip from 'jszip';
import { readFileSync } from 'node:fs';

// "Compare versions — what changed and who it favours." Rules only unless a test mocks the AI route.
const SUMMARY = /^Their revision made 7 changes: 3 worse for you, 3 better, 1 neutral; risk index \d+ → \d+\.$/;

async function offline(page: Page) {
  await page.route('**/api/analyze', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ai: false }) }));
}
const change = (page: Page, clause: string) => page.locator(`[data-testid="change"][data-clause="${clause}"]`);

test('one-click compare demo: summary, side-by-side word diff, risk deltas and verdicts, with no upload and no AI call', async ({ page }) => {
  let posts = 0;
  await page.route('**/api/analyze', (r) => {
    if (r.request().method() === 'POST') posts++;
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ai: true, model: 'claude-haiku-5-5' }) });
  });
  await page.goto('/');
  await expect(page.locator('.versions')).toContainText('Fictional contract and fictional revised draft');
  await page.getByTestId('demo-compare').click();

  await expect(page.getByTestId('compare-summary')).toHaveText(SUMMARY);
  await expect(page.getByTestId('compare')).toContainText('Fictional sample');
  await expect(page.getByRole('note')).toContainText('Not legal advice');
  await expect(page.getByTestId('change')).toHaveCount(7);
  await expect(page.getByTestId('cmp-count-worse').locator('b')).toHaveText('3');
  await expect(page.getByTestId('cmp-count-better').locator('b')).toHaveText('3');
  await expect(page.getByTestId('cmp-count-neutral').locator('b')).toHaveText('1');
  expect(Number(await page.getByTestId('risk-after').innerText())).toBeGreaterThanOrEqual(Number(await page.getByTestId('risk-before').innerText()));

  // Word-level diff, side by side: the original column strikes "three (3", the revised column inserts "five (5".
  const nonCompete = change(page, '6.1');
  await expect(nonCompete.getByTestId('verdict')).toHaveText('Worse for you');
  await expect(nonCompete.getByTestId('col-before').locator('del')).toContainText('three (3');
  await expect(nonCompete.getByTestId('col-after').locator('ins')).toContainText('five (5');
  await expect(nonCompete.getByTestId('col-before').locator('ins')).toHaveCount(0);
  await expect(nonCompete.getByTestId('delta')).toHaveText('Non-compete period extended from 3 years to 5 years — still rated high risk.');

  // Fuzzy alignment: the penalty clause moved from 4.2 to 4.3 because a new 4.2 was inserted.
  await expect(change(page, '4.3').getByTestId('renumbered')).toContainText('was §4.2');
  await expect(change(page, '4.3').getByTestId('delta')).toContainText('Delay penalty lowered from 2% per day to 1% per day; the penalty is now capped');
  await expect(change(page, '4.2').getByTestId('delta')).toHaveText('New red flag introduced: Uncapped penalty / liquidated damages.');
  await expect(change(page, '4.2').getByTestId('col-before')).toContainText('Not in the original');
  await expect(change(page, '7.2').getByTestId('delta')).toContainText('liability cap raised from EUR 1,000 to EUR 50,000');
  await expect(change(page, '4.1').getByTestId('verdict')).toHaveText('Neutral');
  await expect(page.getByTestId('compare-trust')).toContainText('No AI call was made');
  expect(posts).toBe(0);
});

test('the verdict follows the selected party, and the verdict cards filter the list', async ({ page }) => {
  await offline(page);
  await page.goto('/');
  await page.getByTestId('demo-compare').click();
  await expect(page.getByTestId('cmp-party-Supplier')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('compare-explain')).toHaveCount(0); // no AI on this server: the button is not offered

  await page.getByTestId('cmp-count-worse').click();
  await expect(page.getByTestId('change')).toHaveCount(3);
  await page.getByTestId('cmp-count-worse').click();
  await expect(page.getByTestId('change')).toHaveCount(7);

  await page.getByTestId('cmp-party-Distributor').click();
  await expect(change(page, '6.1').getByTestId('verdict')).toHaveText('Better for you');
  await expect(change(page, '7.2').getByTestId('verdict')).toHaveText('Worse for you');
  await page.getByTestId('cmp-party-neutral').click();
  await expect(page.getByTestId('compare-summary')).toHaveText(/^The revision made 7 changes: 3 riskier, 3 safer, 1 neutral; risk index \d+ → \d+\.$/);
  await expect(change(page, '6.1').getByTestId('verdict')).toHaveText('Riskier');
});

test('upload two versions, then export the change list to the e-mail draft and a tracked-changes .docx', async ({ page }) => {
  await offline(page);
  await page.goto('/');
  await expect(page.getByTestId('compare-run')).toBeDisabled();
  await page.getByTestId('compare-original').setInputFiles('samples/export-distribution.txt');
  await page.getByTestId('compare-revised').setInputFiles('samples/export-distribution-v2.txt');
  await page.getByTestId('compare-run').click();

  // Uploaded files start as a neutral review; picking a seat turns "riskier" into "worse for you".
  await expect(page.getByTestId('compare-summary')).toHaveText(/^The revision made 7 changes: 3 riskier/);
  await page.getByTestId('cmp-party-Supplier').click();
  await expect(page.getByTestId('compare-summary')).toHaveText(SUMMARY);
  await expect(page.getByTestId('compare')).not.toContainText('Fictional sample'); // uploads are not labelled as samples
  await page.getByTestId('compare-preamble').locator('summary').click();
  await expect(page.getByTestId('compare-preamble').locator('ins').first()).toContainText('REVISED DRAFT');

  const download = page.waitForEvent('download');
  await page.getByTestId('compare-docx').click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^clauseradar-compare-.*\.docx$/);
  const zip = await JSZip.loadAsync(readFileSync((await file.path())!));
  const xml = await zip.file('word/document.xml')!.async('string');
  expect(xml).toContain('Their revision made 7 changes');
  expect(xml).toContain('Clause 6.1 — Exclusivity — Worse for you');
  expect(xml).toContain('<w:del ');
  expect(xml).toContain('<w:ins ');
  expect(xml).toContain('Not legal advice');

  await page.getByTestId('cmp-tab-email').click();
  const email = page.getByTestId('compare-email');
  await expect(email).toHaveValue(/Dear Distributor team,/);
  await expect(email).toHaveValue(/accept the changes to clauses 3\.1, 4\.3 \(was 4\.2\) and 7\.2/);
  await expect(email).toHaveValue(/Clause 6\.1 \(Exclusivity\) — Non-compete period extended from 3 years to 5 years/);

  // The revised draft can go straight into a normal full scan.
  await page.getByTestId('scan-revised').click();
  await expect(page.getByTestId('analyze')).toBeVisible();
  await expect(page.locator('.setup-doc h2')).toHaveText('export-distribution-v2.txt');
});

test('a file that cannot be read gives a clear message and stays on the landing page', async ({ page }) => {
  await offline(page);
  await page.goto('/');
  await page.getByTestId('compare-original').setInputFiles('samples/export-distribution.txt');
  await page.getByTestId('compare-revised').setInputFiles({ name: 'notes.zip', mimeType: 'application/zip', buffer: Buffer.from('not a contract') });
  await page.getByTestId('compare-run').click();
  await expect(page.getByTestId('compare-error')).toContainText('Unsupported file type');
  await expect(page.getByTestId('compare')).toHaveCount(0);
});

test('optional AI only explains: grounded explanations are kept, invented quotes and numbers are discarded, verdicts never change', async ({ page }) => {
  let sent = '';
  await page.route('**/api/analyze', async (r) => {
    if (r.request().method() === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ai: true, model: 'claude-haiku-5-5' }) });
    sent = r.request().postData() ?? '';
    const req = r.request().postDataJSON() as { mode: string; changes: { id: string; clauseId: string }[] };
    const id = (clause: string) => req.changes.find((c) => c.clauseId === clause)!.id;
    return r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        model: 'claude-haiku-5-5',
        explanations: [
          { id: id('6.1'), quote: 'for five (5) years thereafter', explanation: 'Mock: the lock-out after the contract ends grows from 3 to 5 years.' },
          { id: id('3.1'), quote: 'within ninety (90) days of receipt', explanation: 'Mock: waiting 90 days costs you about EUR 37,500 a year.' },
          { id: id('7.2'), quote: 'The Distributor accepts unlimited liability for everything.', explanation: 'Mock: their cap is gone.' },
        ],
      }),
    });
  });
  await page.goto('/');
  await page.getByTestId('demo-compare').click();
  await expect(page.getByTestId('ai-explanation')).toHaveCount(0);
  await page.getByTestId('compare-explain').click();

  await expect(page.getByTestId('compare-ai-meta')).toContainText('1 kept / 2 discarded');
  await expect(page.getByTestId('ai-explanation')).toHaveCount(1);
  await expect(change(page, '6.1').getByTestId('ai-explanation')).toContainText('grows from 3 to 5 years');
  await page.getByText('Show discarded AI explanations').click();
  await expect(page.getByTestId('compare-trust')).toContainText('numbers that are in neither version (37500)');
  await expect(page.getByTestId('compare-trust')).toContainText('its quote is not in the clause');
  // Verdicts and the summary are the rule engine's and are unchanged.
  await expect(page.getByTestId('compare-summary')).toHaveText(SUMMARY);
  await expect(change(page, '7.2').getByTestId('verdict')).toHaveText('Better for you');

  // Only the changed clauses were sent, flagged as a compare request, with no legal names or contact details.
  const body = JSON.parse(sent) as { mode: string; changes: unknown[]; clauses?: unknown };
  expect(body.mode).toBe('compare');
  expect(body.changes).toHaveLength(7);
  expect(body.clauses).toBeUndefined();
  expect(sent).not.toContain('Halcyon');
  expect(sent).not.toContain('nordwind-retail.example');
});

test('AI failure leaves the rule-based comparison in place', async ({ page }) => {
  await page.route('**/api/analyze', (r) =>
    r.request().method() === 'GET'
      ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ai: true, model: 'claude-haiku-5-5' }) })
      : r.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: 'Daily AI budget reached. Showing offline rules.' }) }),
  );
  await page.goto('/');
  await page.getByTestId('demo-compare').click();
  await page.getByTestId('compare-explain').click();
  await expect(page.getByTestId('compare-ai-error')).toContainText('Daily AI budget reached');
  await expect(page.getByTestId('compare-summary')).toHaveText(SUMMARY);
  await expect(page.getByTestId('change')).toHaveCount(7);
});

test('mobile 375 px: the compare card and the compare view do not scroll sideways', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await offline(page);
  const noOverflow = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.goto('/');
  await noOverflow();
  await page.getByTestId('demo-compare').click();
  await expect(page.getByTestId('change')).toHaveCount(7);
  await noOverflow();
  await page.getByTestId('cmp-tab-email').click();
  await noOverflow();
});
