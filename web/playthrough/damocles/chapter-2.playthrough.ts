import { test } from '@playwright/test';

import { playChapter2, startChapter2 } from './chapter-2.ts';
import { recordRun } from './run.ts';

test('Chapter 2: Moorby to NOVA TRIGGER 4 on Metis', async ({
  page
}, testInfo) => {
  await recordRun(
    page,
    testInfo,
    {
      id: 'chapter-2',
      setup: await startChapter2(page),
      title: 'Moorby to NOVA TRIGGER 4 on Metis'
    },
    playChapter2
  );
});
