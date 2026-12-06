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
  await page.getByTestId('file-input').setInputFiles({ name: 'archive.zip', mimeType: 'application/zip', buffer: Buffer.from('x') });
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

test('click-sync: a finding highlights its clause in the sticky contract panel, and a clause highlights its findings', async ({ page }) => {
  await offline(page);
  await page.goto('/');
  await page.getByTestId('demo').click();
  await expect(page.getByTestId('trust')).toBeVisible({ timeout: 5_000 });
  const inView = (testId: string, selector: string) =>
    page.evaluate(
      ([t, s]) => {
        const box = document.querySelector(`[data-testid="${t}"]`)!.getBoundingClientRect();
        const el = document.querySelector(s)!.getBoundingClientRect();
        return el.top >= Math.max(box.top, 0) - 1 && el.top < Math.min(box.bottom, window.innerHeight);
      },
      [testId, selector],
    );

  // Finding -> clause: pick a finding far down the list, so the contract panel has to scroll to it.
  const finding = page.getByTestId('finding').nth(12);
  const clauseId = (await finding.getAttribute('data-clause'))!;
  await finding.locator('.clause-ref').click();
  const clause = page.locator(`[id="clause-${clauseId}"]`);
  await expect(clause).toHaveClass(/active/);
  await expect(page.locator('.clause.active')).toHaveCount(1);
  await expect(finding).toHaveClass(/active/);
  await expect(clause.locator('mark.on')).not.toHaveCount(0);
  await expect.poll(() => inView('contract-scroll', '.clause.active')).toBe(true);
  // The contract panel is sticky: it is still on screen although the page is scrolled deep into the findings.
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
  await expect(page.getByTestId('contract-panel')).toBeInViewport();

  // Clause -> findings: clicking a flagged clause marks every finding of that clause, and only those.
  const target = page.getByTestId('clause').first();
  const targetId = (await target.getAttribute('id'))!.replace('clause-', '');
  await page.getByTestId('contract-scroll').evaluate((el) => el.scrollTo(0, 0));
  await target.locator('.clause-id').click();
  await expect(target).toHaveClass(/active/);
  const expected = await page.locator(`[data-testid="finding"][data-clause="${targetId}"]`).count();
  expect(expected).toBeGreaterThan(0);
  await expect(page.locator('.card.active')).toHaveCount(expected);
  for (const c of await page.locator('.card.active').all()) expect(await c.getAttribute('data-clause')).toBe(targetId);
  await expect(page.locator('.card.active').first()).toBeInViewport();

  // Same from the keyboard, and from another tab: the clause number is a button that brings the findings back.
  await page.getByTestId('tab-email').click();
  const second = page.getByTestId('clause').nth(1);
  await second.locator('.clause-id').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('tab-findings')).toHaveAttribute('aria-selected', 'true');
  await expect(second).toHaveClass(/active/);
  await expect(page.locator('.clause.active')).toHaveCount(1);
  await expect(page.locator('.card.active').first()).toBeInViewport();
});

test('summary row: four equal cards, and they filter the findings', async ({ page }) => {
  await offline(page);
  await page.goto('/');
  await page.getByTestId('demo').click();
  await expect(page.getByTestId('trust')).toBeVisible({ timeout: 5_000 });
  const boxes = () => page.locator('[data-testid="stats"] > *').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ w: Math.round(r.width), h: Math.round(r.height), y: Math.round(r.top) })));
  let b = await boxes();
  expect(b).toHaveLength(4);
  expect(new Set(b.map((x) => x.w)).size).toBe(1);
  expect(new Set(b.map((x) => x.h)).size).toBe(1);
  expect(new Set(b.map((x) => x.y)).size).toBe(1); // one row at 1440 px
  const red = Number(await page.getByTestId('count-red').locator('b').innerText());
  await page.getByTestId('count-red').click();
  await expect(page.getByTestId('count-red')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('finding')).toHaveCount(red);
  await page.setViewportSize({ width: 375, height: 740 });
  b = await boxes();
  expect(new Set(b.map((x) => x.w)).size).toBe(1);
  expect(new Set(b.map((x) => x.h)).size).toBe(1);
  expect(new Set(b.map((x) => x.y)).size).toBe(2); // 2 x 2 on a phone
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test('sticky section bar: tabs have tab semantics and the .docx download is one click, visible without scrolling', async ({ page }) => {
  await offline(page);
  await page.goto('/');
  await page.getByTestId('demo').click();
  await expect(page.getByTestId('trust')).toBeVisible({ timeout: 5_000 });
  const dl = page.getByTestId('download-redline-docx');
  // Visible on arrival (1440 x 900), on the default Findings tab, with no scrolling and no tab switch.
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expect(dl).toBeInViewport({ ratio: 1 });
  await expect(dl).toContainText('.docx (tracked changes)');
  await expect(dl).toBeEnabled();

  // ARIA tabs: roles, selection, panel wiring and arrow-key navigation.
  const tabs = page.getByRole('tablist', { name: 'Report sections' }).getByRole('tab');
  await expect(tabs).toHaveCount(5); // Findings, Redline, Deadlines, Coverage, E-mail
  await expect(page.getByTestId('tab-findings')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'tab-findings');
  await page.getByTestId('tab-findings').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('tab-redline')).toBeFocused();
  await expect(page.getByTestId('tab-redline')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'tab-redline');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('tab-findings')).toHaveAttribute('aria-selected', 'true');

  // Still pinned under the top bar after scrolling deep into the findings; one click downloads a real .docx.
  await page.getByTestId('finding').last().scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(800);
  await expect(dl).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('tab-findings')).toBeInViewport({ ratio: 1 });
  const bar = await page.getByTestId('side-head').boundingBox();
  expect(bar!.y).toBeLessThan(90);
  const download = page.waitForEvent('download');
  await dl.click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^clauseradar-redline-.*\.docx$/);
  const fs = await import('node:fs');
  expect(fs.readFileSync((await file.path())!).subarray(0, 2).toString()).toBe('PK');

  // Phone: the bar stays pinned and the button is still reachable with no horizontal scroll.
  await page.setViewportSize({ width: 375, height: 740 });
  await page.getByTestId('finding').nth(5).scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 200);
  await expect(dl).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test('homepage hero: one headline, one primary action, upload as the secondary path', async ({ page }) => {
  await offline(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await expect(page.getByTestId('demo')).toContainText('Load realistic sample');
  await expect(page.locator('.landing .btn.primary')).toHaveCount(1);
  await expect(page.getByTestId('demo')).toBeInViewport({ ratio: 1 });
  // Honesty messaging stays: fictional-sample labels, the limits of the quote check, the disclaimer.
  await expect(page.locator('.hero')).toContainText('Fictional');
  await expect(page.locator('.how')).toContainText('not that the explanation is right');
  await expect(page.getByRole('note')).toContainText('Not legal advice');
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('upload-link').click();
  await chooser;
});

test('instant demo scan screen is honest: no "Claude is reviewing", clause count matches the report', async ({ page }) => {
  await page.route('**/api/analyze', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ai: true, model: 'claude-haiku-5-5' }) }));
  await page.goto('/');
  await expect(page.getByTestId('ai-status')).toContainText('AI online');
  await page.getByTestId('demo').click();
  const scan = page.getByTestId('scanning');
  await expect(scan).toHaveAttribute('data-mode', 'offline');
  await expect(scan).not.toContainText('Claude');
  await expect(scan).not.toContainText('10–25');
  const n = (await scan.locator('h2').innerText()).match(/\d+/)![0];
  await expect(page.getByTestId('trust')).toContainText('Instant demo', { timeout: 5_000 });
  await expect(page.locator('.results-head')).toContainText(`${n} clauses`);
  // From the instant demo, one more click shows the AI layer: the recorded Claude run, still without an API call.
  await page.getByTestId('trust-recorded').click();
  await expect(page.getByTestId('recorded-badge')).toContainText('4 Dec 2026', { timeout: 8_000 });
});

test('recorded Claude review: real cached AI output, labelled with its date, zero API calls', async ({ page }) => {
  let posts = 0;
  await page.route('**/api/analyze', (r) => {
    if (r.request().method() === 'POST') posts++;
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ai: true, model: 'claude-haiku-5-5' }) });
  });
  await page.goto('/');
  await page.getByTestId('demo-recorded').click();
  await expect(page.getByTestId('scanning')).toHaveAttribute('data-mode', 'recorded');
  await expect(page.getByTestId('scanning')).not.toContainText('10–25');
  await expect(page.getByTestId('recorded-badge')).toContainText('4 Dec 2026', { timeout: 8_000 });
  await expect(page.getByTestId('recorded-note')).toContainText('No API call was made');
  await expect(page.getByTestId('trust')).toContainText('AI claims verified against the contract text');
  await expect(page.locator('.results-head')).toContainText('Claude Haiku 5.5 + rule engine');
  // The header must not claim a live model while a stored response is replayed.
  await expect(page.getByTestId('ai-status')).toHaveText(/Recorded run/);
  await expect(page.getByTestId('ai-status')).not.toContainText('AI online');
  expect(posts).toBe(0);
});

test('real CUAD contract card: unmodified third-party contract with the recorded Claude review', async ({ page }) => {
  let posts = 0;
  await page.route('**/api/analyze', (r) => {
    if (r.request().method() === 'POST') posts++;
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ai: false }) });
  });
  await page.goto('/');
  await page.getByTestId('sample-cuad').click();
  await expect(page.getByTestId('recorded-badge')).toBeVisible({ timeout: 8_000 });
  await expect(page.locator('.results-head')).toContainText('Real contract');
  await expect(page.locator('.results-head')).toContainText('as the Distributor');
  await expect(page.getByTestId('trust')).toContainText('0 discarded');
  expect(posts).toBe(0);
});

test('scanned contract: a photo is read with on-device OCR (no upload) and then scanned by the rules', async ({ page }) => {
  test.setTimeout(240_000);
  await offline(page);
  const external: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.hostname !== 'localhost') external.push(r.url());
  });
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles('samples/scanned/export-distribution-photo.png');
  await expect(page.getByTestId('ocr-note')).toBeVisible({ timeout: 180_000 });
  await expect(page.getByTestId('ocr-note')).toContainText('the image was not uploaded');
  await page.getByTestId('party-Supplier').click();
  await page.getByTestId('analyze').click();
  await expect(page.getByText('Uncapped penalty / liquidated damages')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Payment term of 120 days')).toBeVisible();
  expect(external).toEqual([]); // engine, model and image all stay on this origin
});

test('scanned PDF without a text layer is OCR-ed page by page instead of being rejected', async ({ page }) => {
  test.setTimeout(300_000);
  await offline(page);
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles('samples/scanned/export-distribution-scan.pdf');
  await expect(page.getByTestId('ocr-note')).toContainText('2 pages recognised', { timeout: 240_000 });
  await expect(page.locator('.setup-doc .mono')).toContainText(/\b(1[5-9]|2\d) clauses/);
});

test('market check: flagged clauses are compared with real CUAD contracts, with the sample size shown', async ({ page }) => {
  await offline(page);
  await page.goto('/');
  await page.getByTestId('demo').click();
  const renewal = page.locator('[data-testid="finding"][data-clause="9.1"]').getByTestId('market-check');
  await expect(renewal).toHaveText(/^Market check: \d{2,} CUAD contracts state a notice period to stop a renewal; this one \(180 days\) is longer than in \d+% of them \(median \d+ days\)\. Source: CUAD$/);
  await expect(page.getByTestId('market-check').first()).toContainText('of 510 CUAD contracts');
});
