import { expect, test } from '@playwright/test';

// Captures the README / Devpost screenshots into docs/screenshots.
// Deterministic/offline only: /api/analyze is stubbed to { ai: false }, so no AI call can be made.
test.describe.configure({ mode: 'serial' });
const dir = 'docs/screenshots';

test('desktop walkthrough', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.route('**/api/analyze', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ai: false }) }));
  await page.goto('/');
  await expect(page.getByTestId('ai-status')).not.toHaveText(/Checking/);
  await page.screenshot({ path: `${dir}/01-landing.png` });
  await page.getByTestId('sample-export').click();
  await page.screenshot({ path: `${dir}/02-setup.png` });
  await page.getByTestId('analyze').click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${dir}/03-scanning.png` });
  await expect(page.getByTestId('trust')).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${dir}/04-results.png` });
  await page.screenshot({ path: `${dir}/04b-results-full.png`, fullPage: true });
  await page.getByTestId('finding').nth(1).locator('.counter summary').click();
  await page.getByTestId('finding').nth(1).locator('.clause-ref').click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${dir}/05-finding-focus.png` });
  await page.getByTestId('tab-redline').click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${dir}/06-redline.png` });
  await page.getByTestId('tab-email').click();
  await page.screenshot({ path: `${dir}/07-email.png` });
});

test('compare versions', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.route('**/api/analyze', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ai: false }) }));
  await page.goto('/');
  await page.getByTestId('demo-compare').click();
  await expect(page.getByTestId('change')).toHaveCount(7);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${dir}/10-compare.png` });
  await page.screenshot({ path: `${dir}/10b-compare-full.png`, fullPage: true });
});

test('mobile + dark', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark' });
  const page = await ctx.newPage();
  await page.route('**/api/analyze', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ai: false }) }));
  await page.goto('/');
  await page.screenshot({ path: `${dir}/08-mobile-landing-dark.png` });
  await page.getByTestId('sample-freelance').click();
  await page.getByTestId('analyze').click();
  await expect(page.getByTestId('trust')).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${dir}/09-mobile-results-dark.png` });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await ctx.close();
});

test('recorded Claude review + real CUAD contract', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.route('**/api/analyze', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ai: true, model: 'claude-haiku-5-5' }) }));
  await page.goto('/');
  await page.getByTestId('demo-recorded').click();
  await expect(page.getByTestId('recorded-badge')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${dir}/11-recorded-ai.png` });
  await page.getByRole('button', { name: 'New contract' }).click();
  await page.getByTestId('sample-cuad').click();
  await expect(page.getByTestId('recorded-badge')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${dir}/12-cuad-real.png` });
});

test('market check + OCR', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.route('**/api/analyze', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ai: false }) }));
  await page.goto('/');
  await page.getByTestId('demo').click();
  const card = page.locator('[data-testid="finding"][data-clause="9.1"]');
  await card.locator('.clause-ref').click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${dir}/13-market-check.png` });
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles('samples/scanned/export-distribution-photo.png');
  await expect(page.getByTestId('ocr-note')).toBeVisible({ timeout: 180_000 });
  await page.screenshot({ path: `${dir}/14-ocr-setup.png` });
});
