import { defineConfig } from '@playwright/test';

import browser from '../playwright.config.ts';

export default defineConfig({
  ...browser,
  reporter: 'list',
  testDir: '../e2e',
  testMatch: 'ecs-benchmark.bench.ts',
  timeout: 120_000,
  workers: 1
});
