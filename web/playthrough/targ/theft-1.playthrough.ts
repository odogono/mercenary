import { test } from '@playwright/test';

import { recordRun } from './run.ts';
import { newGame } from './session.ts';
import { NEW_GAME, playTheft1 } from './theft.ts';

test('Theft Chapter 1: Dominion Dart and 09-06 equipment', async ({
  page
}, testInfo) => {
  await newGame(page);
  await recordRun(
    page,
    testInfo,
    {
      id: 'theft-1',
      setup: NEW_GAME,
      title: 'Theft: Dominion Dart, Photon Emitter and Poweramp at 09-06'
    },
    playTheft1
  );
});
