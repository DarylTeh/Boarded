import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 600_000,
  workers: 1,
  use: {
    actionTimeout: 30_000,
    baseURL: 'http://127.0.0.1:8799',
    viewport: { width: 1280, height: 900 },
  },
  webServer: {
    command: 'node node_modules/tsx/dist/cli.mjs src/app/server/main.ts',
    url: 'http://127.0.0.1:8799',
    reuseExistingServer: false,
    env: { BOARDED_PORT: '8799', BOARDED_DATA_DIR: `.boarded-data/e2e-${Date.now()}` },
  },
});
