import { test } from '@playwright/test';

import { playChapter6, startChapter6 } from './chapter-6.ts';
import { HAGGLED_REWARD } from './novabomb.ts';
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
      setup: await startChapter6(page),
      title: 'Chaldea to the destruction of DAMOCLES'
    },
    playing => playChapter6(playing, HAGGLED_REWARD)
  );
});
