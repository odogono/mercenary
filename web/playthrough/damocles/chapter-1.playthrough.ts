import { test } from '@playwright/test';

import { NEW_GAME, newGame, playChapter1 } from './chapter-1.ts';
import { recordRun } from './run.ts';

test('Chapter 1: Capital Spaceport to the Eagle in the air', async ({
  page
}, testInfo) => {
  await newGame(page);
  await recordRun(
    page,
    testInfo,
    {
      id: 'chapter-1',
      setup: NEW_GAME,
      title: 'Capital Spaceport to the Eagle'
    },
    playChapter1
  );
});
