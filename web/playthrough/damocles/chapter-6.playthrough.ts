import { test } from '@playwright/test';

import { startChapter4 } from './chapter-4.ts';
import { playChapter6 } from './chapter-6.ts';
import { BUILT_START_REWARD } from './novabomb.ts';
import { recordRun } from './run.ts';

test('Chapter 6: Chaldea to the destruction of DAMOCLES', async ({
  page
}, testInfo) => {
  // A flight across Gaea and a crossing of space to a moving comet at the game's own speed.
  test.setTimeout(40 * 60_000);
  await recordRun(
    page,
    testInfo,
    {
      id: 'chapter-6',
      setup: await startChapter4(page),
      title: 'Chaldea to the destruction of DAMOCLES'
    },
    playing => playChapter6(playing, BUILT_START_REWARD)
  );
});
