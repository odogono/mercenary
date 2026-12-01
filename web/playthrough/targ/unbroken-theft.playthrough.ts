import { test } from '@playwright/test';

import { recordRun } from './run.ts';
import { newGame } from './session.ts';
import {
  NEW_GAME,
  playTheft1,
  playTheft2,
  playTheft3,
  playTheft4
} from './theft.ts';

/// Unbroken Run of Szymon Ender's Theft solution: Chapters T1 to T4 played back to back in one
/// session from a New Game with no built start between them.
test('Unbroken Run (Theft): New Game to Escape with the Novadrive', async ({
  page
}, testInfo) => {
  test.setTimeout(60 * 60_000);
  await newGame(page);
  await recordRun(
    page,
    testInfo,
    {
      id: 'unbroken-theft',
      setup: NEW_GAME,
      title: 'New Game to Escape (Theft solution), unbroken'
    },
    async playing => {
      await playTheft1(playing);
      await playTheft2(playing);
      await playTheft3(playing);
      await playTheft4(playing);
    }
  );
});
