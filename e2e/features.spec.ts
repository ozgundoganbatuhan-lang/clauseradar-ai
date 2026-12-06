import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';

async function offline(page: Page) {
  await page.route('**/api/analyze', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ai: false }) }));
}
async function demo(page: Page) {
  await offline(page);
  await page.goto('/');
  await page.getByTestId('demo').click();
  await expect(page.getByTestId('trust')).toContainText('Instant demo');
}

test('deadline calendar: renewal opt-out date from the start date, .ics with the verbatim clause', async ({ page }) => {
  await demo(page);
  await page.getByTestId('tab-dates').click();
  await page.getByTestId('deadline-start').fill('2027-01-01');
  const optOut = page.locator('[data-testid="deadline"][data-kind="renewal-optout"]');
  await expect(optOut).toContainText('5 Jul 2029');
  await expect(optOut).toContainText('one hundred eighty (180) days before expiry');
  await expect(page.locator('[data-testid="deadline"][data-kind="term-end"]')).toContainText('1 Jan 2030');
  await expect(page.locator('[data-testid="deadline"][data-kind="payment"]')).toContainText('Rolling');
  const dl = page.waitForEvent('download');
  await page.getByTestId('download-ics').click();
  const file = await dl;
  expect(file.suggestedFilename()).toMatch(/\.ics$/);
  const ics = fs.readFileSync((await file.path())!, 'utf8').replace(/\r\n /g, '');
  expect(ics).toContain('BEGIN:VCALENDAR');
  expect(ics).toContain('DTSTART;VALUE=DATE:20290705');
  expect(ics).toContain('renews automatically for successive three-year periods');
});

test('what-if live redline: apply the counter-proposal, clause and risk index re-scored instantly', async ({ page }) => {
  await demo(page);
  const card = page.locator('[data-testid="finding"][data-clause="9.1"]').first();
  await card.getByTestId('whatif-open').click();
  await expect(card.getByTestId('whatif')).toContainText('Rule engine only');
  await expect(card.getByTestId('whatif-index')).toHaveText('92 → 92');
  await card.getByTestId('whatif-apply').click();
  await expect(card.getByTestId('whatif-after')).toContainText('0 high');
  await expect(card.getByTestId('whatif-index')).toHaveText('92 → 91');
  await card.getByTestId('whatif-text').fill('The Supplier shall pay all penalties without limit.');
  await expect(card.getByTestId('whatif-result')).toBeVisible();
  // the report itself is untouched
  await expect(page.getByTestId('risk-index')).toHaveText('92');
});

test('share link: the report round-trips through the URL fragment, no server request', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await demo(page);
  await page.getByTestId('share').click();
  await expect(page.getByTestId('share-panel')).toContainText('including the full contract text');
  const url = await page.getByTestId('share-url').inputValue();
  expect(url).toMatch(/\/#r=[A-Za-z0-9_-]+$/);
  expect(url.length).toBeLessThan(60_000);
  const reqs: string[] = [];
  const p2 = await context.newPage();
  await offline(p2);
  p2.on('request', (r) => reqs.push(r.url()));
  await p2.goto(url);
  await expect(p2.getByTestId('shared-badge')).toBeVisible();
  await expect(p2.getByTestId('risk-index')).toHaveText('92');
  await expect(p2.getByTestId('shared-note')).toContainText('18 of 18 quotes were found verbatim');
  expect(reqs.some((u) => u.includes('#r=') || u.includes('r='))).toBe(false); // fragment never leaves the browser
  await p2.getByRole('button', { name: 'New contract' }).click();
  expect(p2.url()).not.toContain('#r=');
});

test('a damaged share link shows an error, not a broken report', async ({ page }) => {
  await offline(page);
  await page.goto('/#r=AAAAnotvalid');
  await expect(page.getByText('This shared report link is damaged')).toBeVisible();
});

test('mobile: deadlines, what-if and share fit a 390 px screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await demo(page);
  await page.locator('[data-testid="finding"][data-clause="9.1"]').first().getByTestId('whatif-open').click();
  await page.getByTestId('tab-dates').click();
  await expect(page.getByTestId('deadline').first()).toBeVisible();
  await page.getByTestId('share').click();
  await expect(page.getByTestId('share-panel')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test('sample library: real open-licence templates load in one click with attribution', async ({ page }) => {
  await offline(page);
  await page.goto('/');
  await expect(page.locator('.lib-credit')).toContainText('CC BY 4.0');
  await page.getByTestId('sample-cp-psa').click();
  await expect(page.getByTestId('party-Customer')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('analyze').click();
  await expect(page.getByTestId('template-badge')).toContainText('Common Paper Professional Services Agreement, CC BY 4.0');
  await expect(page.getByTestId('risk-index')).toHaveText('40');
  await page.getByRole('button', { name: 'New contract' }).click();
  await page.getByTestId('sample-cp-nda').click();
  await page.getByTestId('analyze').click();
  await expect(page.getByTestId('risk-index')).toHaveText('1');
  await expect(page.getByTestId('template-badge')).toContainText('Mutual NDA');
});

test('plain-English toggle and the before-you-sign checklist print view', async ({ page }) => {
  await demo(page);
  const card = page.locator('[data-testid="finding"][data-clause="4.2"]').first();
  await page.getByTestId('plain-toggle').click();
  await expect(page.getByTestId('plain-toggle')).toHaveAttribute('aria-pressed', 'true');
  await expect(card.getByTestId('plain-text')).toContainText('no top limit');
  await expect(page.getByTestId('plain-grade')).toContainText(/grade \d+ → \d+/);
  await page.evaluate(() => (window.print = () => document.body.setAttribute('data-printed', document.body.className)));
  await page.getByTestId('print-checklist').click();
  // Step 1: an on-screen preview, no print dialog yet.
  const pv = page.getByTestId('checklist-preview');
  await expect(pv).toBeVisible();
  await expect(pv).toContainText('Fix before signing (14)');
  expect(await page.evaluate(() => document.body.getAttribute('data-printed'))).toBeNull();
  // Step 2: print from the preview.
  await page.getByTestId('checklist-print-now').click();
  expect(await page.evaluate(() => document.body.getAttribute('data-printed'))).toContain('printing-checklist');
  await page.getByTestId('checklist-close').click();
  await expect(pv).toBeHidden();
  await page.evaluate(() => document.body.classList.add('printing-checklist'));
  await page.emulateMedia({ media: 'print' });
  const cl = page.getByTestId('checklist');
  await expect(cl).toBeVisible();
  await expect(cl).toContainText('Fix before signing (14)');
  await expect(cl).toContainText('Push back if you can (3)');
  await expect(cl).toContainText('Last day to stop the automatic renewal');
  await expect(page.getByTestId('contract-panel')).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await expect(cl).toBeHidden();
});

test('legal depth: relevant law filtered to German law, coverage map with spotter, experimental tax and blind spots', async ({ page }) => {
  await demo(page);
  await expect(page.getByTestId('law-scope')).toContainText('German law chosen');
  const law = page.locator('[data-testid="finding"][data-clause="3.2"]').first().getByTestId('law');
  await expect(law).toContainText('Relevant law to check');
  await expect(law).toContainText('2011/7/EU');
  await expect(law).toContainText('qualified lawyer');
  for (const href of await page.getByTestId('law').locator('a').evaluateAll((els) => els.map((e) => e.getAttribute('href')))) expect(href).toMatch(/^https:\/\//);
  // UK/US-only entries are not shown under German law.
  await expect(page.getByTestId('law').filter({ hasText: 'Unfair Contract Terms Act' })).toHaveCount(0);
  // The risk numbers are unchanged by the new layers.
  await expect(page.getByTestId('risk-index')).toHaveText('92');

  await page.getByTestId('tab-coverage').click();
  await expect(page.getByTestId('tax-head')).toContainText('experimental — not evaluated');
  await expect(page.locator('[data-testid="tax-note"][data-rule="tax-price-basis"]')).toContainText('§2.1');
  await expect(page.getByTestId('blind-spot')).toHaveCount(13);
  await expect(page.getByTestId('checked')).toContainText('Liability cap and exclusions');
  await page.locator('[data-testid="tax-note"] .clause-ref').first().click();
  await expect(page.locator('#clause-2\\.1')).toHaveClass(/active/);
});
