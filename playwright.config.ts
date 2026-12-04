import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  fullyParallel: false,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:5174', trace: 'off' },
  webServer: [
    { command: 'npx vite --port 5174 --strictPort', url: 'http://localhost:5174', reuseExistingServer: true, timeout: 60_000 },
    // Cost-cap e2e: AI "configured" with a dummy key but AI_DAILY_CAP=0, so no Anthropic call can be made.
    {
      command: 'npx vite --port 5175 --strictPort',
      url: 'http://localhost:5175',
      reuseExistingServer: false,
      timeout: 60_000,
      env: { AI_DAILY_CAP: '0', ANTHROPIC_API_KEY: 'dummy-e2e-key-never-sent', KV_REST_API_URL: '', KV_REST_API_TOKEN: '' },
    },
  ],
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
});
