import { expect, test, type Page } from '@playwright/test';

/** Forces offline mode (no AI) so results are deterministic. */
async function offline(page: Page) {
  await page.route('**/api/analyze', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ai: false }) }));
}

test('shows the not-legal-advice disclaimer on every screen', async ({ page }) => {
  await offline(page);
  await page.goto('/');
  await expect(page.getByRole('note')).toContainText('Not legal advice');
  await page.getByTestId('sample-freelance').click();
  await expect(page.getByRole('note')).toContainText('Not legal advice');
});

test('one-click demo: full results in about 2 s with no upload and no AI call', async ({ page }) => {
  let posts = 0;
  await page.route('**/api/analyze', (r) => {
    if (r.request().method() === 'POST') posts++;
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ai: true, model: 'claude-haiku-5-5' }) });
  });
  await page.goto('/');
  const demo = page.getByTestId('demo');
  await expect(demo).toBeVisible();
  await expect(demo).toBeFocused();
  const t0 = Date.now();
  await demo.click();
  await expect(page.getByTestId('trust')).toContainText('Instant demo', { timeout: 5_000 });
  expect(Date.now() - t0).toBeLessThan(2_500);
  expect(Number(await page.getByTestId('count-red').locator('b').innerText())).toBeGreaterThanOrEqual(10);
  expect(posts).toBe(0);
});

test('offline sample scan: red flags, redline and e-mail', async ({ page }) => {
  await offline(page);
  await page.goto('/');
  await expect(page.getByTestId('ai-status')).toHaveText(/Offline rules engine/);
  await page.getByTestId('sample-export').click();
  await expect(page.getByTestId('party-Supplier')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('analyze').click();
  await expect(page.getByTestId('trust')).toContainText('Offline mode', { timeout: 15_000 });
  expect(Number(await page.getByTestId('count-red').locator('b').innerText())).toBeGreaterThanOrEqual(10);
  await expect(page.getByTestId('finding').first()).toContainText('High risk');
  await page.getByTestId('tab-redline').click();
  await expect(page.locator('.redline-text ins').first()).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByTestId('download-redline').click();
  expect((await download).suggestedFilename()).toMatch(/^clauseradar-redline-.*\.html$/);
  const docx = page.waitForEvent('download');
  await page.getByTestId('download-redline-docx').click();
  const file = await docx;
  expect(file.suggestedFilename()).toMatch(/^clauseradar-redline-.*\.docx$/);
  const fs = await import('node:fs');
  expect(fs.readFileSync((await file.path())!).subarray(0, 2).toString()).toBe('PK'); // a real zip container
  await page.getByTestId('tab-email').click();
  await expect(page.getByTestId('email')).toHaveValue(/Clause 4\.2/);
});

test('perspective flips the radar: distributor sees clause 7.2 cap as favourable', async ({ page }) => {
  await offline(page);
  await page.goto('/');
  await page.getByTestId('sample-export').click();
  await page.getByTestId('party-Distributor').click();
  await page.getByTestId('analyze').click();
  await expect(page.getByTestId('trust')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/In your favour: very low liability cap/)).toBeVisible();
});

test('AI mode: verified quotes are kept, hallucinated quotes are discarded', async ({ page }) => {
  await page.route('**/api/analyze', async (r) => {
    if (r.request().method() === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ai: true, model: 'claude-haiku-5-5' }) });
    const req = r.request().postDataJSON();
    // Identifiers must be redacted before leaving the browser.
    expect(JSON.stringify(req)).not.toContain('designer@example.com');
    const body = {
      model: 'claude-haiku-5-5',
      summary: 'Mock AI verdict: heavily one-sided against the Contractor.',
      negotiationEmail: 'Subject: Mock email\n\nKind regards,',
      findings: [
        { ref: '', clauseId: '2.1', category: 'Payment', severity: 'amber', favours: 'them', title: 'No deposit or milestones', quote: 'The Client shall pay the Contractor USD 9,500 for the Services.', explanation: 'All money arrives at the end.', counterProposal: 'The Client shall pay 30% on signature, 40% on first draft and 30% on final delivery.', confidence: 0.8 },
        { ref: '', clauseId: '6.1', category: 'Liability', severity: 'red', favours: 'them', title: 'Invented clause', quote: 'The Contractor must hand over their first-born child.', explanation: 'Hallucination.', counterProposal: '', confidence: 0.9 },
      ],
    };
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.goto('/');
  await expect(page.getByTestId('ai-status')).toHaveText(/AI online/);
  await page.getByTestId('sample-freelance').click();
  await page.getByTestId('analyze').click();
  await expect(page.getByTestId('summary')).toHaveText(/Mock AI verdict/, { timeout: 20_000 });
  await expect(page.getByTestId('trust')).toContainText('1 of 2 AI claims verified');
  await expect(page.getByTestId('trust')).toContainText('1 discarded');
  await expect(page.getByText('No deposit or milestones')).toBeVisible();
  await expect(page.getByTestId('finding').filter({ hasText: 'Invented clause' })).toHaveCount(0);
  await page.getByText('Show discarded AI claims').click();
  await expect(page.locator('.rejected')).toContainText('first-born');
});

test('AI failure falls back to the offline rule engine', async ({ page }) => {
  await page.route('**/api/analyze', (r) =>
    r.request().method() === 'GET'
      ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ai: true, model: 'claude-haiku-5-5' }) })
      : r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'AI rate-limited. Running offline rules only.' }) }),
  );
  await page.goto('/');
  await page.getByTestId('sample-saas').click();
  await page.getByTestId('analyze').click();
  await expect(page.getByTestId('trust')).toContainText('AI rate-limited', { timeout: 20_000 });
  expect(Number(await page.getByTestId('count-red').locator('b').innerText())).toBeGreaterThan(3);
});

for (const ext of ['pdf', 'docx']) {
  test(`upload a ${ext.toUpperCase()} contract`, async ({ page }) => {
    await offline(page);
    await page.goto('/');
    await page.getByTestId('file-input').setInputFiles(`samples/saas-subscription.${ext}`);
    await expect(page.getByTestId('party-Customer')).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('party-Customer').click();
    await page.getByTestId('analyze').click();
    await expect(page.getByTestId('trust')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Your data may be used for any purpose / AI training')).toBeVisible();
    await expect(page.locator('.clause-id', { hasText: /^6\.1$/ })).toBeVisible();
  });
}

test('rejects unsupported files with a clear message', async ({ page }) => {
  await offline(page);
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('x') });
  await expect(page.getByRole('alert')).toContainText('Unsupported file type');
});

test('one-click demo shows a real rejection from the quote check, labelled as a demo', async ({ page }) => {
  await offline(page);
  await page.goto('/');
  await page.getByTestId('demo').click();
  const guard = page.getByTestId('guard-demo');
  await expect(guard).toContainText('Demo of the quote check', { timeout: 5_000 });
  await expect(guard).toContainText('did not come from AI');
  await expect(guard).toContainText('Rejected');
  await expect(guard).toContainText('quote not found in the contract');
  // The fabricated claim never becomes a finding.
  await expect(page.getByTestId('finding').filter({ hasText: 'waives all rights to payment' })).toHaveCount(0);
});

test('AI mode: party names are masked, and an AI explanation with invented numbers is reverted', async ({ page }) => {
  await page.route('**/api/analyze', async (r) => {
    if (r.request().method() === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ai: true, model: 'claude-haiku-5-5' }) });
    const req = r.request().postDataJSON();
    const sent = JSON.stringify(req);
    expect(sent).not.toMatch(/Halcyon|Nordwind/);
    expect(sent).toContain('[PARTY_A]');
    const penalty = req.ruleFindings.find((f: { clauseId: string }) => f.clauseId === '4.2');
    const term = req.ruleFindings.find((f: { clauseId: string }) => f.clauseId === '3.1');
    const body = {
      model: 'claude-haiku-5-5',
      summary: 'Mock verdict.',
      negotiationEmail: 'Subject: Mock\n\nKind regards,',
      findings: [
        { ref: penalty.id, clauseId: '4.2', category: penalty.category, severity: penalty.severity, favours: 'them', title: 't', quote: '', explanation: 'MOCK-BAD At 7% per day you would owe EUR 999,000 within a week.', counterProposal: '', confidence: 0.8 },
        { ref: term.id, clauseId: '3.1', category: term.category, severity: term.severity, favours: 'them', title: 't', quote: '', explanation: 'MOCK-GOOD Waiting 120 days for payment means you finance the buyer.', counterProposal: '', confidence: 0.8 },
      ],
    };
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.goto('/');
  await page.getByTestId('sample-export').click();
  await page.getByTestId('analyze').click();
  await expect(page.getByTestId('explanations')).toContainText('1 kept / 1 reverted', { timeout: 20_000 });
  await expect(page.getByTestId('trust')).toContainText('including 2 party names');
  await expect(page.getByText(/MOCK-GOOD/)).toBeVisible();
  await expect(page.getByText(/MOCK-BAD/)).toHaveCount(0);
  await page.getByText('Show reverted AI explanations').click();
  await expect(page.locator('.rejected').filter({ hasText: '999000' })).toBeVisible();
});

test('non-English contract: a clear warning instead of a silent empty result', async ({ page }) => {
  await offline(page);
  await page.goto('/');
  const tr = Array(6)
    .fill('İşbu sözleşme taraflar arasında imzalanmıştır ve her iki taraf için bağlayıcıdır. Satıcı ürünleri otuz gün içinde teslim eder. Alıcı bedeli doksan gün içinde öder ve gecikme halinde her gün için yüzde iki ceza işler. Taraflar bu sözleşme ile ilgili her türlü uyuşmazlık için İzmir mahkemelerinin yetkili olduğunu kabul eder.')
    .join('\n\n');
  await page.getByTestId('file-input').setInputFiles({ name: 'sozlesme.txt', mimeType: 'text/plain', buffer: Buffer.from(tr, 'utf8') });
  await expect(page.getByTestId('language-warning')).toContainText('Turkish, not English', { timeout: 10_000 });
  await page.getByTestId('analyze').click();
  await expect(page.getByTestId('language-warning')).toContainText('does not mean the contract is safe', { timeout: 15_000 });
});

test('mobile 375 px: no horizontal scroll on any screen, and the flow works by keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await offline(page);
  const noOverflow = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.goto('/');
  await noOverflow();
  // Keyboard only: the demo button has focus on load; Enter runs it.
  await expect(page.getByTestId('demo')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('trust')).toBeVisible({ timeout: 5_000 });
  await noOverflow();
  // A finding's quote is reachable and operable from the keyboard.
  const quote = page.getByTestId('finding').first().locator('blockquote');
  await quote.focus();
  await expect(quote).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.clause.active')).toHaveCount(1);
  await page.getByTestId('tab-redline').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.redline-text').first()).toBeVisible();
  await noOverflow();
  await page.getByTestId('tab-email').click();
  await noOverflow();
  // Visible focus ring on the primary controls.
  await page.getByTestId('tab-findings').focus();
  await page.keyboard.press('Tab');
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle);
  expect(outline).not.toBe('none');
});
