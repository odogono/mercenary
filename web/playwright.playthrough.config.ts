import { defineConfig } from '@playwright/test';

import { TITLES } from './playthrough/titles.ts';

/// The Solution Playthrough: each Title's published solutions played through the browser by player
/// inputs, to find where the session cannot follow them. It is a gap-finding run that gates only
/// on Step Regressions: a gap the committed Gap Ledger records stops its own chapter, and a step
/// it records as passed that a run does not complete fails that chapter's test. It takes minutes,
/// so it stays out of `test:e2e` and `bun run check`. Run it with `bun run test:playthrough`, or
/// by hand on CI with the Playthrough workflow. A Title's Unbroken Runs replay a full route in
/// one session, so they run only with `bun run test:playthrough:unbroken`, which sets
/// `PLAYTHROUGH_UNBROKEN`.
const port = Number(process.env['PORT'] ?? 5173);

export default defineConfig({
  expect: { timeout: 10_000 },
  // A failed step stops its own Playthrough Chapter, never the run.
  fullyParallel: false,
  globalSetup: './playthrough/global-setup.ts',
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: 'playthrough-report' }]
  ],
  // One project per registered Title: `bun run test:playthrough --project damocles`.
  projects: Object.keys(TITLES).map(id => ({
    name: id,
    testDir: `./playthrough/${id}`
  })),
  testIgnore: process.env['PLAYTHROUGH_UNBROKEN']
    ? []
    : ['**/unbroken*.playthrough.ts'],
  testMatch: '**/*.playthrough.ts',
  // Chapters play at the game's own speed, so they take minutes.
  timeout: 30 * 60_000,
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    screenshot: 'off',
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
  // One renderer: a chapter steers by frames, and a second page competing for it stretches them.
  workers: 1
});
