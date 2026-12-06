import path from 'path';
import { defineConfig } from '@playwright/test';

const isVisual = process.env.PW_VISUAL === '1';
const isVideo = process.env.PW_VIDEO === '1';
const slowMoMs = process.env.PW_SLOWMO
  ? Number(process.env.PW_SLOWMO)
  : isVideo
    ? 160
    : isVisual
      ? 450
      : 0;
const reportDir = process.env.PW_REPORT_DIR
  ? path.resolve(process.env.PW_REPORT_DIR)
  : path.resolve(__dirname, 'playwright-report');

const browserChannel =
  process.env.PW_BROWSER_CHANNEL !== undefined
    ? process.env.PW_BROWSER_CHANNEL || undefined
    : 'chrome';
const viewWidth = Number(process.env.PW_WIDTH) || 1920;
const viewHeight = Number(process.env.PW_HEIGHT) || 1080;

export default defineConfig({
  testDir: './tests',
  timeout: isVideo || isVisual ? 360_000 : 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: reportDir }]
  ],
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:5173',
    ...(browserChannel ? { channel: browserChannel } : {}),
    viewport: { width: viewWidth, height: viewHeight },
    actionTimeout: isVideo || isVisual ? 15_000 : 10_000,
    screenshot: 'on',
    trace: 'retain-on-failure',
    video: isVideo
      ? { mode: 'on', size: { width: viewWidth, height: viewHeight } }
      : 'off',
    launchOptions: {
      slowMo: Number.isFinite(slowMoMs) ? slowMoMs : 0,
      args: ['--disable-dev-shm-usage', `--window-size=${viewWidth},${viewHeight}`]
    }
  }
});
