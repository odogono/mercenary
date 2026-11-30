import { test } from '@playwright/test';

import { playChapter4, startChapter4 } from './chapter-4.ts';
import { BUILT_START_REWARD } from './novabomb.ts';
import { recordRun } from './run.ts';

test('Chapter 4: Chaldea to the destruction of ICARUS', async ({
  page
}, testInfo) => {
  // Two flights across Gaea and a crossing of space at the game's own speed.
  test.setTimeout(40 * 60_000);
  await recordRun(
    page,
    testInfo,
    {
      id: 'chapter-4',
      setup: await startChapter4(page),
      title: 'Chaldea to the destruction of ICARUS'
    },
    playing => playChapter4(playing, { sessionReward: BUILT_START_REWARD })
  );
});
