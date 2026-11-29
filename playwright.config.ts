import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

const CHROME = '/usr/bin/google-chrome';

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 375, height: 667 },
    ...(existsSync(CHROME) ? { launchOptions: { executablePath: CHROME } } : {}),
  },
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
