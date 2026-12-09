import { defineConfig } from '@playwright/test';

/**
 * Configuracion E2E (Caja Opaca) para SGPBII - Modulo P3.0 (UP-CRUV).
 * Ejecucion secuencial (workers: 1) contra servidor local y MySQL real.
 */
export default defineConfig({
  testDir: './specs',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  expect: {
    timeout: 10_000,
  },
  outputDir: './test-results',
  reporter: [
    ['list'],
    ['html', { outputFolder: './playwright-report', open: 'never' }],
  ],
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:3000',
    channel: 'msedge',
    locale: 'es-PA',
    timezoneId: 'America/Panama',
    viewport: { width: 1280, height: 800 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  webServer:
    process.env.E2E_SKIP_WEBSERVER === '1'
      ? undefined
      : {
          command: process.env.E2E_SERVER_CMD || 'npm.cmd run start',
          url: process.env.E2E_BASE_URL || 'http://localhost:3000',
          reuseExistingServer: true,
          timeout: 120_000,
        },
});
