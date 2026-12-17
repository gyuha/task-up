import { defineConfig } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const API = 'http://127.0.0.1:4311';
const WEB = 'http://127.0.0.1:5311';

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  workers: 1,
  forbidOnly: true,
  use: { baseURL: WEB, viewport: { width: 1440, height: 900 }, locale: 'en-US', trace: 'retain-on-failure' },
  webServer: [
    {
      command: 'pnpm --filter api build && pnpm --filter api start',
      env: { PORT: '4311', DATA_DIR: mkdtempSync(join(tmpdir(), 'task-up-e2e-')) },
      url: `${API}/api/auth/me`,
      reuseExistingServer: false,
    },
    {
      command: 'pnpm --filter web build && pnpm --filter web exec vite preview --host 127.0.0.1 --port 5311',
      env: { API_URL: API },
      url: WEB,
      reuseExistingServer: false,
    },
  ],
});
