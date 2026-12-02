import { test } from '@playwright/test';

import { playPurchase1 } from './purchase.ts';
import { recordRun } from './run.ts';
import { newGame } from './session.ts';
import { NEW_GAME } from './theft.ts';

test('Purchase Chapter 1: Dominion Dart and 09-06 supplies', async ({
  page
}, testInfo) => {
  await newGame(page);
  await recordRun(
    page,
    testInfo,
    {
      id: 'purchase-1',
      setup: NEW_GAME,
      title: 'Purchase: Dominion Dart and the first supply run at 09-06'
    },
    playPurchase1
  );
});
