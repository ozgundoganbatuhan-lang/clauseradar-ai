import { expect, test } from '@playwright/test';

// Real server path, no mocks: this dev server runs with AI_DAILY_CAP=0 and a dummy key
// (see playwright.config.ts), so /api/analyze reports AI as configured but the cost cap
// blocks the Anthropic call. The UI must fall back to the offline engine and say why.
test.use({ baseURL: 'http://localhost:5175' });

test('daily cost cap: real /api/analyze refuses the AI call and the UI explains the offline fallback', async ({ page }) => {
  const posts: number[] = [];
  page.on('response', (r) => {
    if (r.url().endsWith('/api/analyze') && r.request().method() === 'POST') posts.push(r.status());
  });
  await page.goto('/');
  await expect(page.getByTestId('ai-status')).toHaveText(/AI online/);
  await page.getByTestId('sample-export').click();
  await page.getByTestId('analyze').click();
  await expect(page.getByTestId('trust')).toContainText('Offline mode', { timeout: 20_000 });
  await expect(page.getByTestId('trust')).toContainText('AI is switched off on this deployment (AI_DAILY_CAP=0)');
  expect(posts).toEqual([429]);
  expect(Number(await page.getByTestId('count-red').locator('b').innerText())).toBeGreaterThanOrEqual(10);
});

test('daily budget used up: the reason is shown next to the offline results', async ({ page }) => {
  await page.route('**/api/analyze', (r) =>
    r.request().method() === 'GET'
      ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ai: true, model: 'claude-haiku-5-5' }) })
      : r.fulfill({
          status: 429,
          contentType: 'application/json',
          body: JSON.stringify({ limit: 'daily', error: 'Daily AI budget for this public demo is used up (40 AI calls per UTC day, resets 00:00 UTC). Showing offline rules.' }),
        }),
  );
  await page.goto('/');
  await page.getByTestId('sample-saas').click();
  await page.getByTestId('analyze').click();
  await expect(page.getByTestId('trust')).toContainText('Daily AI budget for this public demo is used up', { timeout: 20_000 });
});

test('per-IP limit: the reason is shown next to the offline results', async ({ page }) => {
  await page.route('**/api/analyze', (r) =>
    r.request().method() === 'GET'
      ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ai: true, model: 'claude-haiku-5-5' }) })
      : r.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ limit: 'ip', error: 'Per-visitor limit reached (8 AI scans per 10 minutes) — showing offline rules. Try again in a few minutes.' }) }),
  );
  await page.goto('/');
  await page.getByTestId('sample-freelance').click();
  await page.getByTestId('analyze').click();
  await expect(page.getByTestId('trust')).toContainText('Per-visitor limit reached', { timeout: 20_000 });
});
