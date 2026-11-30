import { test } from '@playwright/test';

import { playChapter3, startChapter3 } from './chapter-3.ts';
import { recordRun } from './run.ts';

test('Chapter 3: Metis to buying the HI-FI on Gaea', async ({
  page
}, testInfo) => {
  await recordRun(
    page,
    testInfo,
    {
      id: 'chapter-3',
      setup: await startChapter3(page),
      title: 'Metis to buying the HI-FI on Gaea'
    },
    playChapter3
  );
});
