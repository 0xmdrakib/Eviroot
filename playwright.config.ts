import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: [['html', { open: 'never' }]],
  use: { baseURL: 'http://127.0.0.1:32847', trace: 'on-first-retry', screenshot: 'only-on-failure' },
  webServer: { command: 'npm run dev -- --port 32847 --hostname 127.0.0.1', url: 'http://127.0.0.1:32847', env: { NEXT_PUBLIC_E2E_MODE: '1'}, reuseExistingServer: false, timeout: 120_000 },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] } },
  ],
});
