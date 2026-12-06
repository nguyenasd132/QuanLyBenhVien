import { defineConfig } from '@playwright/test';

const isVisual = process.env.PW_VISUAL === '1';

export default defineConfig({
  testDir: './tests',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: 'playwright-report' }]
  ],
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:5173',
    channel: 'chrome',
    viewport: { width: 1366, height: 860 },
    actionTimeout: 10_000,
    screenshot: 'on',
    trace: 'retain-on-failure',
    video: 'off',
    launchOptions: {
      slowMo: isVisual ? 450 : 0,
      args: ['--disable-dev-shm-usage']
    }
  }
});
