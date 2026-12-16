import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

import { defineConfig } from '@playwright/test';

// Playwright's Node workers build Dion start positions from the same
// NorthTalk text imports that Bun and the browser load.
registerHooks({
  load(url, context, nextLoad) {
    if (url.startsWith('file:') && url.endsWith('.talk')) {
      const source = readFileSync(new URL(url), 'utf8');
      return {
        format: 'module',
        shortCircuit: true,
        source: 'export default ' + JSON.stringify(source)
      };
    }
    return nextLoad(url, context);
  }
});

const port = Number(process.env['PORT'] ?? 5173);

export default defineConfig({
  expect: { timeout: process.env['CI'] ? 15_000 : 5000 },
  fullyParallel: false,
  reporter: [['list'], ['html', { open: 'never' }]],
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  // Leave time for complete menu journeys on CI's software renderer.
  timeout: process.env['CI'] ? 120_000 : 30_000,
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'retain-on-failure',
    viewport: { height: 900, width: 1280 }
  },
  webServer: {
    command: 'bun run dev',
    env: { MERCENARY_E2E: '1' },
    reuseExistingServer: false,
    stderr: 'pipe',
    stdout: 'pipe',
    url: `http://127.0.0.1:${port}`
  },
  // fullyParallel: false still allows separate files to compete for the renderer.
  workers: process.env['CI'] ? 1 : '50%'
});
